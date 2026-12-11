import { DataError, pack, unpack } from './store.mjs';
import { recordPath } from './registry.mjs';
import { authorizeWrite, canRead, policyContext } from './policies.mjs';
const requireAccess = allowed => { if (!allowed) throw new DataError('permission-denied','You do not have access to this record.'); };
const encode = s => ({ path:s.ref.path, id:s.id, version:s.version, data:pack(s.data()) ?? null });
function resolve(value, now) {
  if (value?.__codovateType==='serverTimestamp' && Object.keys(value).length===1) return now;
  if (value?.__codovateType==='timestamp' && Object.keys(value).length===2 && Number.isFinite(value.milliseconds) && Math.abs(value.milliseconds)<8640000000000000) return new Date(value.milliseconds);
  if (Array.isArray(value)) return value.map(v=>resolve(v,now));
  if (value&&typeof value==='object') {
    const entries=Object.entries(value);
    if (entries.some(([key])=>['__proto__','constructor','prototype'].includes(key))) throw new DataError('invalid-argument','Invalid record field.');
    return Object.fromEntries(entries.map(([k,v])=>[k,resolve(v,now)]));
  }
  return value;
}
const field = (s, key) => key==='__name__'?s.id:key.split('.').reduce((v,k)=>v?.[k],s.data());
const scalar = v=>v instanceof Date?v.getTime():v;
function matches(doc, constraint) {
  const x=scalar(field(doc,constraint.field)), value=unpack(constraint.value), y=scalar(value);
  switch (constraint.op) {
    case '==': return JSON.stringify(x)===JSON.stringify(y);
    case '!=': return x!==undefined&&JSON.stringify(x)!==JSON.stringify(y);
    case '>': return x>y; case '>=': return x>=y; case '<': return x<y; case '<=': return x<=y;
    case 'array-contains': return Array.isArray(x)&&x.includes(y);
    case 'in': return Array.isArray(y)&&y.includes(x);
    case 'array-contains-any': return Array.isArray(x)&&Array.isArray(y)&&y.some(v=>x.includes(v));
    case 'not-in': return x!==undefined&&Array.isArray(y)&&!y.includes(x);
    default: throw new DataError('invalid-argument','Unsupported filter.');
  }
}
const compare = (a,b,orders) => {
  for (const order of orders) {
    const x=scalar(field(a,order.field)),y=scalar(field(b,order.field));
    const n=x===y?0:x==null?-1:y==null?1:x<y?-1:1;
    if(n) return n*(order.direction==='desc'?-1:1);
  }
  return a.id.localeCompare(b.id,'en');
};
function constraintsFor(data) {
  const constraints=data.constraints||[];
  if(!Array.isArray(constraints)||constraints.length>30) throw new DataError('invalid-argument','Too many filters.');
  for(const c of constraints) {
    if(!c||!['where','orderBy','limit','startAfter'].includes(c.type)) throw new DataError('invalid-argument','Invalid filter.');
    if(c.type==='where'&&!['==','!=','>','>=','<','<=','array-contains','in','array-contains-any','not-in'].includes(c.op)) throw new DataError('invalid-argument','Invalid filter.');
    if(['where','orderBy'].includes(c.type)&& (typeof c.field!=='string'||!/^(?:__name__|[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)*)$/.test(c.field))) throw new DataError('invalid-argument','Invalid filter field.');
    if(c.type==='limit'&&(!Number.isInteger(c.value)||c.value<1||c.value>10000)) throw new DataError('invalid-argument','Invalid page size.');
  }
  return constraints;
}
export async function dataGateway({ db, actor, data }) {
  if(!data||typeof data!=='object'||JSON.stringify(data).length>1_000_000) throw new DataError('invalid-argument','Invalid data request.');
  if(data.action==='get') {
    recordPath(data.path);
    return db.runTransaction(async tx=>{
      const snap=await tx.get({path:data.path});
      requireAccess(await canRead(policyContext(tx,actor),data.path,snap.data()));
      return encode(snap);
    }, {readOnly:true});
  }
  if(data.action==='query'||data.action==='count') {
    recordPath(data.path,true);
    const constraints=constraintsFor(data);
    return db.runTransaction(async tx=>{
      const ctx=policyContext(tx,actor), where=constraints.filter(c=>c.type==='where');
      const orders=constraints.filter(c=>c.type==='orderBy');
      if(!orders.some(o=>o.field==='__name__')) orders.push({field:'__name__',direction:orders.at(-1)?.direction||'asc'});
      const rows=await tx.list(data.path,where), visible=[];
      for(const row of rows) if(where.every(c=>matches(row,c))&&orders.every(o=>field(row,o.field)!==undefined)&&await canRead(ctx,row.ref.path,row.data(),true)) visible.push(row);
      visible.sort((a,b)=>compare(a,b,orders));
      const cursor=constraints.find(c=>c.type==='startAfter');
      let result=visible;
      if(cursor) {
        if(!cursor.document || typeof cursor.document.id!=='string'||!cursor.document.data) throw new DataError('invalid-argument','Invalid page cursor.');
        const anchor={ id:cursor.document.id, data:()=>unpack(cursor.document.data) };
        result=result.filter(s=>compare(s,anchor,orders)>0);
      }
      const size=constraints.find(c=>c.type==='limit')?.value||10000;
      if(data.action==='count') return {count:result.slice(0,size).length};
      if(result.length>10000) throw new DataError('failed-precondition','Use pagination for this directory.');
      return {docs:result.slice(0,size).map(encode)};
    }, {readOnly:true});
  }
  if(data.action!=='commit'||!actor?.uid) throw new DataError('unauthenticated','Sign in to continue.');
  const writes=data.writes, reads=data.reads||[];
  if(!Array.isArray(writes)||writes.length>100||!Array.isArray(reads)||reads.length>200||new Set(writes.map(w=>w.path)).size!==writes.length) throw new DataError('invalid-argument','Invalid transaction.');
  return db.runTransaction(async tx=>{
    const now=new Date(), before=new Map(), after=new Map(), ctx=policyContext(tx,actor,after,now);
    for(const read of reads) {
      recordPath(read.path);
      const snap=await tx.get({path:read.path});
      requireAccess(await canRead(ctx,read.path,snap.data()));
      if(snap.version!==read.version) throw new DataError('aborted','The record changed. Retry the transaction.');
    }
    for(const w of writes) {
      recordPath(w.path);
      if(!['set','update','delete'].includes(w.type)) throw new DataError('invalid-argument','Invalid write.');
      const old=(await tx.get({path:w.path})).data(); before.set(w.path,old);
      if(w.type==='update'&&!old) throw new DataError('not-found','The record no longer exists.');
      if(w.type==='delete') after.set(w.path,undefined);
      else {
        const value=resolve(w.data,now);
        if(!value||Array.isArray(value)||typeof value!=='object') throw new DataError('invalid-argument','Invalid record.');
        after.set(w.path,w.type==='update'||w.merge?{...old,...value}:value);
      }
    }
    for(const w of writes) await authorizeWrite(ctx,w.path,before.get(w.path),after.get(w.path));
    for(const w of writes) w.type==='delete'?tx.delete({path:w.path}):tx.set({path:w.path},after.get(w.path));
    return { committed:true };
  });
}
