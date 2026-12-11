// Application data is stored in Supabase PostgreSQL. Firebase supplies identity only.
// This small compatibility API preserves existing screens and transaction callbacks.
import { apiRequest } from './apiTransport';
import { auth } from './firebase';
export class Timestamp {
  constructor(seconds,nanoseconds=0) { this.seconds=seconds;this.nanoseconds=nanoseconds; }
  static fromDate(date) {return Timestamp.fromMillis(date.getTime());}
  static fromMillis(ms) {const seconds=Math.floor(ms/1000);return new Timestamp(seconds,Math.floor((ms-seconds*1000)*1e6));}
  static now() {return Timestamp.fromMillis(Date.now());}
  toMillis() {return this.seconds*1000+this.nanoseconds/1e6;}
  toDate() {return new Date(this.toMillis());}
  isEqual(other) {return this.seconds===other?.seconds&&this.nanoseconds===other?.nanoseconds;}
  valueOf() {return this.toMillis();}
}
const timestampKey='__codovateType';
const encode = value => {
  if(value instanceof Timestamp||value instanceof Date) return {[timestampKey]:'timestamp',milliseconds:value instanceof Date?value.getTime():value.toMillis()};
  if(Array.isArray(value)) return value.map(encode);
  if(value&&typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]));
  return value;
};
const decode = value => {
  if(value?.[timestampKey]==='timestamp') return Timestamp.fromMillis(value.milliseconds);
  if(Array.isArray(value)) return value.map(decode);
  if(value&&typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decode(v)]));
  return value;
};
export const serverTimestamp = () => ({[timestampKey]:'serverTimestamp'});
function pathOf(base,parts) { return [base?.path,...parts].filter(v=>v!==undefined&&v!=='').join('/'); }
export function collection(base,...parts) {return {kind:'collection',path:pathOf(base,parts),constraints:[]};}
export function doc(base,...parts) {
  const path=base?.kind==='collection'&&!parts.length?`${base.path}/${crypto.randomUUID().replaceAll('-','')}`:pathOf(base,parts);
  return {kind:'document',path,id:path.split('/').at(-1)};
}
export const documentId=()=> '__name__';
export const where=(field,op,value)=>({type:'where',field,op,value});
export const orderBy=(field,direction='asc')=>({type:'orderBy',field,direction});
export const limit=value=>({type:'limit',value});
export const startAfter=snapshot=>({type:'startAfter',document:{id:snapshot.id,data:snapshot.data()}});
export const query=(ref,...constraints)=>({...ref,constraints:[...(ref.constraints||[]),...constraints]});
const metadata=Object.freeze({fromCache:false,hasPendingWrites:false});
function documentSnapshot(raw) {
  const data=raw.data===null?undefined:decode(raw.data);
  return {id:raw.id,ref:doc(null,raw.path),version:raw.version,exists:()=>data!==undefined,data:()=>data,get:field=>field.split('.').reduce((v,k)=>v?.[k],data),metadata};
}
export async function getDoc(ref) {return documentSnapshot(await apiRequest('applicationData',{action:'get',path:ref.path}));}
export async function getDocs(ref) {
  const result=await apiRequest('applicationData',encode({action:'query',path:ref.path,constraints:ref.constraints||[]}));
  const docs=result.docs.map(documentSnapshot);
  return {docs,size:docs.length,empty:!docs.length,metadata,forEach:fn=>docs.forEach(fn)};
}
export const getDocsFromServer=getDocs;
export async function getCountFromServer(ref) {
  const result=await apiRequest('applicationData',encode({action:'count',path:ref.path,constraints:ref.constraints||[]}));return {data:()=>result};
}
function writer(writes) {
  return {
    set(ref,data,options) {writes.push({type:'set',path:ref.path,data,merge:options?.merge===true});return this;},
    update(ref,data) {writes.push({type:'update',path:ref.path,data});return this;},
    delete(ref) {writes.push({type:'delete',path:ref.path});return this;},
  };
}
async function commit(writes,reads=[]) {
  const result=await apiRequest('applicationData',encode({action:'commit',writes,reads}));
  for(const entry of subscriptions.values()) { clearTimeout(entry.timer); if(entry.loading) entry.invalidate=true; else entry.load(); }
  return result;
}
export function writeBatch() {const writes=[];return {...writer(writes),commit:()=>commit(writes)};}
export async function setDoc(ref,data,options) {const w=[];writer(w).set(ref,data,options);await commit(w);}
export async function updateDoc(ref,data) {await commit([{type:'update',path:ref.path,data}]);}
export async function deleteDoc(ref) {await commit([{type:'delete',path:ref.path}]);}
export async function addDoc(ref,data) {const created=doc(ref);await setDoc(created,data);return created;}
export async function runTransaction(_database,callback) {
  const uid=auth?.currentUser?.uid;
  for(let attempt=0;attempt<5;attempt++) {
    const reads=[],writes=[],tx={...writer(writes),async get(ref) {const result=await getDoc(ref);reads.push({path:ref.path,version:result.version});return result;}};
    const result=await callback(tx);
    if(auth?.currentUser?.uid!==uid) throw new Error('Your account changed. Please retry.');
    try {await commit(writes,reads);return result;} catch(error) {if(!/aborted$/.test(error.code||'')||attempt===4) throw error;}
  }
}
// Shared, visibility-aware polling avoids one timer per component and retry storms.
// Transactions notify listeners immediately; chat/presence poll at 2–3 seconds,
// other clients refresh within 8 seconds.
const subscriptions=new Map();
export function onSnapshot(ref,...args) {
  const next=args.find(v=>typeof v==='function'), error=args.filter(v=>typeof v==='function')[1]||(()=>{});
  const uid=auth?.currentUser?.uid||'guest',key=JSON.stringify([uid,encode(ref)]);
  const interval=/conversations\/.*\/(typing|readReceipts)$/.test(ref.path)?2000:/\/messages$/.test(ref.path)?3000:8000;
  let entry=subscriptions.get(key);
  if(!entry) {
    entry={listeners:new Set(),timer:null,loading:false,stopped:false};subscriptions.set(key,entry);
    const load=async()=>{
      if(entry.stopped||entry.loading) return;
      if((auth?.currentUser?.uid||'guest')!==uid) {entry.stopped=true;clearTimeout(entry.timer);return;}
      if(document.visibilityState==='hidden') {entry.timer=setTimeout(load,interval);return;}
      entry.loading=true;
      try {const value=await(ref.kind==='document'?getDoc(ref):getDocs(ref));if(!entry.stopped&&(auth?.currentUser?.uid||'guest')===uid){entry.value=value;for(const listener of entry.listeners)listener.next(value);}}
      catch(e) {if(!entry.stopped){for(const listener of entry.listeners)listener.error(e);entry.stopped=true;if(subscriptions.get(key)===entry)subscriptions.delete(key);}}
      finally {entry.loading=false;if(!entry.stopped)entry.timer=setTimeout(load,entry.invalidate?0:interval);entry.invalidate=false;}
    };
    entry.load=load;queueMicrotask(load);
  }
  const listener={next,error};entry.listeners.add(listener);
  if(entry.value)queueMicrotask(()=>{if(entry.listeners.has(listener))next(entry.value);});
  return ()=>{entry.listeners.delete(listener);if(!entry.listeners.size){entry.stopped=true;clearTimeout(entry.timer);if(subscriptions.get(key)===entry)subscriptions.delete(key);}};
}
