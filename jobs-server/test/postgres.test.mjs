import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createPostgresStore, pack, databaseConfig } from '../src/postgres/store.mjs';
import { dataGateway } from '../src/postgres/gateway.mjs';
import { tableNames } from '../src/postgres/registry.mjs';
import { executeJobsCommand } from '../src/core.mjs';
const alice={uid:'alice',email:'alice@example.com',admin:false},bob={uid:'bob',email:'bob@example.com',admin:false},mallory={uid:'mallory',email:'mallory@example.com',admin:false};
const stamp={__codovateType:'serverTimestamp'};
let sql,db,tail=Promise.resolve();
before(async()=>{
  sql=new PGlite();
  await sql.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await sql.exec(readFileSync(new URL('../../supabase/migrations/202612110001_fresh_application_data.sql',import.meta.url),'utf8'));
  // PGlite has no advisory-lock extension. Its single connection is serialized
  // by this test pool; actual PostgreSQL uses the transaction advisory lock.
  db=createPostgresStore({query:(text,values)=>sql.query(text,values),async connect(){let unlock;const previous=tail;tail=new Promise(r=>unlock=r);await previous;return {
    query:(text,values)=>text.includes('pg_advisory_xact_lock')?Promise.resolve({rows:[]}):sql.query(text,values),release:()=>unlock(),
  };}});
});
after(async()=>{await sql?.close();});
beforeEach(async()=>{
  await sql.exec(`TRUNCATE ${tableNames.map(t=>`codovate.${t}`).join(',')}`);
  await seed('publicStats/community',{registeredStudents:0,updatedAt:new Date()});
});
const call=(actor,data)=>dataGateway({db,actor,data});
const get=(actor,path)=>call(actor,{action:'get',path});
const set=(path,data)=>({type:'set',path,data});
const commit=(actor,writes,reads=[])=>call(actor,{action:'commit',writes,reads});
const seed=(path,data)=>db.runTransaction(async tx=>{tx.set(db.doc(path),data);});
const profile=actor=>({name:actor.uid.toUpperCase(),email:actor.email,college:'',degree:'',graduationYear:'',city:'',bio:'',skills:[],portfolio:'',resumePath:'',resumeUrl:'',createdAt:stamp,updatedAt:stamp});
async function bootstrap(actor) {
  return commit(actor,[set(`users/${actor.uid}`,profile(actor)),set(`adminUsers/${actor.uid}`,{uid:actor.uid,fullName:actor.uid.toUpperCase(),joinedAt:stamp,updatedAt:stamp}),{type:'update',path:'publicStats/community',data:{registeredStudents:(await get(null,'publicStats/community')).data.registeredStudents+1,updatedAt:stamp}}]);
}
const denied=promise=>assert.rejects(promise,error=>error.code==='permission-denied');
async function member(actor) {await bootstrap(actor);await commit(actor,[set(`memberProfiles/${actor.uid}`,{uid:actor.uid,name:actor.uid.toUpperCase(),skills:[],updatedAt:stamp})]);}
const connection=()=>({fromId:'alice',toId:'bob',status:'pending',blockedBy:'',createdAt:stamp,updatedAt:stamp});
const decision=(status,blockedBy='')=>({type:'update',path:'connections/alice_bob',data:{status,blockedBy,updatedAt:stamp}});

test('fresh schema has 46 tables, denies browser database roles and is repeatable',async()=>{
  assert.equal(tableNames.length,46);
  await sql.exec(readFileSync(new URL('../../supabase/migrations/202612110001_fresh_application_data.sql',import.meta.url),'utf8'));
  await sql.exec('SET ROLE anon');
  await assert.rejects(sql.query('SELECT * FROM codovate.profiles'),/permission denied/);
  await sql.exec('RESET ROLE');
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM codovate.profiles')).rows[0].n,0);
});
test('bootstrap uses Firebase text UID and counts the profile once without copying auth users',async()=>{
  await bootstrap(alice);
  const result=await get(alice,'users/alice');
  assert.equal(result.data.email,alice.email);assert.equal(result.data.createdAt.__codovateType,'timestamp');
  assert.equal((await get(null,'publicStats/community')).data.registeredStudents,1);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='auth'")).rows[0].n,0);
});
test('private profiles cannot be read or enumerated by peers or guests',async()=>{
  await bootstrap(alice);
  await denied(get(bob,'users/alice'));await denied(get(null,'users/alice'));
  assert.deepEqual((await call(bob,{action:'query',path:'users'})).docs,[]);
  assert.deepEqual((await call(null,{action:'query',path:'adminUsers'})).docs,[]);
});
test('clients cannot grant admin privileges or replace server-managed media/PDF fields',async()=>{
  await bootstrap(alice);
  for(const data of [{admin:true},{photoUrl:'https://evil.example/fake.jpg',photoAssetId:'stolen'},{resumeId:'stolen'},{email:bob.email}])
    await assert.rejects(commit(alice,[{type:'update',path:'users/alice',data:{...data,updatedAt:stamp}}]));
});
test('unapproved fields reject the entire batch without writing partial records',async()=>{
  const bad={...profile(alice),surprise:'injected'};
  await assert.rejects(commit(alice,[set('users/alice',bad),set('adminUsers/alice',{uid:'alice',fullName:'ALICE',joinedAt:stamp,updatedAt:stamp})]));
  assert.equal((await get(alice,'users/alice')).data,null);
});
test('client timestamps cannot forge creation audit time',async()=>{
  await denied(commit(alice,[set('users/alice',{...profile(alice),createdAt:{__codovateType:'timestamp',milliseconds:1}})]));
});
test('pending connection is visible only to parties; only recipient accepts',async()=>{
  await member(alice);await member(bob);
  await commit(alice,[set('connections/alice_bob',connection())]);
  await denied(get(mallory,'connections/alice_bob'));await denied(commit(alice,[decision('accepted')]));
  await commit(bob,[decision('accepted')]);
  assert.equal((await get(alice,'connections/alice_bob')).data.status,'accepted');
});
test('reverse connections cannot be created and blocked users cannot re-enable a connection',async()=>{
  await member(alice);await member(bob);
  await commit(alice,[set('connections/alice_bob',connection())]);
  await denied(commit(bob,[set('connections/bob_alice',{...connection(),fromId:'bob',toId:'alice'})]));
  await commit(bob,[decision('blocked','bob')]);
  await denied(commit(alice,[decision('declined')]));await denied(commit(alice,[decision('pending')]));
  await commit(bob,[decision('declined')]);
});
test('optimistic conflict aborts the losing write and a retry can proceed',async()=>{
  await bootstrap(alice);
  const read=await get(alice,'users/alice'), versions=[{path:read.path,version:read.version}];
  const update=name=>commit(alice,[{type:'update',path:'users/alice',data:{name,updatedAt:stamp}}],versions);
  const results=await Promise.allSettled([update('FIRST'),update('SECOND')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'aborted');
});
test('chat checks accepted connection, sender identity, membership and blocked state',async()=>{
  await member(alice);await member(bob);
  await commit(alice,[set('connections/alice_bob',connection())]);await commit(bob,[decision('accepted')]);
  await commit(alice,[set('conversations/dm_alice_bob',{kind:'direct',connectionId:'alice_bob',members:['alice','bob'],createdAt:stamp})]);
  const message={senderId:'alice',senderName:'ALICE',text:'Hello',createdAt:stamp};
  await commit(alice,[set('conversations/dm_alice_bob/messages/m1',message)]);
  await denied(get(mallory,'conversations/dm_alice_bob/messages/m1'));
  await denied(commit(bob,[set('conversations/dm_alice_bob/messages/m2',message)]));
  await commit(bob,[decision('blocked','bob')]);
  await denied(get(alice,'conversations/dm_alice_bob/messages/m1'));
  await denied(commit(alice,[set('conversations/dm_alice_bob/messages/m3',message)]));
});
test('a transaction cannot smuggle an invitation acceptance without group membership',async()=>{
  await member(alice);await member(bob);
  await commit(alice,[set('conversations/g1',{kind:'group',title:'Group',ownerId:'alice',members:['alice'],status:'active',createdAt:stamp,updatedAt:stamp})]);
  await commit(alice,[set('groupInvites/g1_bob',{groupId:'g1',ownerId:'alice',studentId:'bob',status:'pending',createdAt:stamp,updatedAt:stamp})]);
  const accept={type:'update',path:'groupInvites/g1_bob',data:{status:'accepted',updatedAt:stamp}};
  await denied(commit(bob,[accept]));
  await commit(bob,[accept,{type:'update',path:'conversations/g1',data:{members:['alice','bob'],updatedAt:stamp}}]);
  assert.deepEqual((await get(bob,'conversations/g1')).data.members,['alice','bob']);
});
test('public query returns published jobs only and supports stable equal-date cursors',async()=>{
  const now=new Date();
  for(const id of ['a','b','c']) await seed(`jobPosts/${id}`,{title:id,status:'published',createdAt:now});
  await seed('jobPosts/d',{title:'private',status:'draft',createdAt:now});
  const constraints=[{type:'orderBy',field:'createdAt',direction:'asc'},{type:'orderBy',field:'__name__',direction:'asc'},{type:'limit',value:2}];
  const first=await call(null,{action:'query',path:'jobPosts',constraints});assert.deepEqual(first.docs.map(d=>d.id),['a','b']);
  const second=await call(null,{action:'query',path:'jobPosts',constraints:[...constraints,{type:'startAfter',document:{id:'b',data:first.docs[1].data}}]});
  assert.deepEqual(second.docs.map(d=>d.id),['c']);
});
test('existing job server commands now commit to PostgreSQL and deny generic job writes',async()=>{
  await bootstrap(alice);
  const profile={companyName:'Codovate',headline:'Hiring',website:'https://example.com',location:'Pune',description:'A company description with enough detail.',logoAssetId:'',bannerAssetId:''};
  await executeJobsCommand({db,uid:'alice',data:{action:'saveEmployerProfile',profile,expectedVersion:0}});
  assert.equal((await get(alice,'jobEmployerProfiles/alice')).data.companyName,'Codovate');
  await denied(commit(alice,[set('jobPosts/fake',{status:'published'})]));
});
test('invalid collection paths and query operators are rejected before querying',async()=>{
  for(const path of ['users/alice/unknown/nope','users/../profiles','constructor/alice','users/alice/too/many/segments'])
    await assert.rejects(get(alice,path));
  await assert.rejects(call(null,{action:'query',path:'jobPosts',constraints:[{type:'where',field:'title',op:'SQL',value:'x'}]}));
});
test('TLS configuration never permits certificate verification to be disabled',()=>{
  const config=databaseConfig(JSON.stringify({host:'aws-1-ap-south-1.pooler.supabase.com',user:'postgres.project',password:'local-test-value',ssl:{rejectUnauthorized:false},ca:'local-ca'}));
  assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.ca,'local-ca');
});
test('contract bundle matches the canonical application schema',()=>{
  assert.deepEqual(JSON.parse(readFileSync(new URL('../src/postgres/contracts.json',import.meta.url))),JSON.parse(readFileSync(new URL('../../database/firestore.schema.json',import.meta.url))));
});
const projectSnapshot=d=>Object.fromEntries(['ownerId','title','description','requiredSkills','capacity','recruitment','lifecycle','members','roles','version'].map(k=>[k,d[k]]));
function projectWrites(id,team,event,actor,create=false) {
  const next={...team,historyId:event,updatedAt:stamp};
  const listing={teamId:id,...Object.fromEntries(['ownerId','title','description','requiredSkills','capacity','recruitment','lifecycle','version'].map(k=>[k,team[k]])),memberCount:team.members.length,updatedAt:stamp};
  return [set(`projectTeams/${id}`,next),set(`projectTeams/${id}/history/${event}`,{teamId:id,actorId:actor.uid,snapshot:projectSnapshot(next),createdAt:stamp}),set(`teamListings/${id}`,listing),...(create?[set(`conversations/${id}`,{kind:'team',teamId:id,createdAt:stamp})]:[])];
}
async function newProject() {
  const team={ownerId:'alice',title:'A real project',description:'Build a working project',requiredSkills:['React'],capacity:2,recruitment:'recruiting',lifecycle:'active',members:['alice'],roles:{alice:'leader'},version:1,createdAt:stamp};
  await commit(alice,projectWrites('p1',team,'created',alice,true));return team;
}
test('project creation atomically produces the private team, public listing, history and chat',async()=>{
  await member(alice);await newProject();
  assert.equal((await get(alice,'teamListings/p1')).data.memberCount,1);
  assert.equal((await get(alice,'projectTeams/p1/history/created')).data.actorId,'alice');
  await denied(get(bob,'projectTeams/p1'));await denied(get(bob,'conversations/p1'));
  const tamper={type:'update',path:'teamListings/p1',data:{memberCount:2,updatedAt:stamp}};
  await denied(commit(bob,[tamper]));
});
test('project membership accepts exactly one pending invite when capacity is two',async()=>{
  await member(alice);await member(bob);await member(mallory);await newProject();
  for(const actor of [bob,mallory]) await commit(alice,[set(`projectTeamInvites/p1_${actor.uid}`,{teamId:'p1',ownerId:'alice',studentId:actor.uid,status:'pending',createdAt:stamp,updatedAt:stamp})]);
  async function join(actor,event) {
    const raw=(await get(actor,'projectTeams/p1')).data;
    // Convert wire timestamps back to the same typed form used in writes.
    const team={...raw,members:[...raw.members,actor.uid],roles:{...raw.roles,[actor.uid]:'member'},version:raw.version+1};
    return commit(actor,[...projectWrites('p1',team,event,actor),{type:'update',path:`projectTeamInvites/p1_${actor.uid}`,data:{status:'accepted',updatedAt:stamp}}]);
  }
  await join(bob,'bob-joined');await assert.rejects(join(mallory,'mallory-joined'));
  assert.deepEqual((await get(alice,'projectTeams/p1')).data.members,['alice','bob']);
  assert.equal((await get(mallory,'projectTeamInvites/p1_mallory')).data.status,'pending');
});
test('project tasks require current membership and an assignee in the team',async()=>{
  await member(alice);await newProject();
  const task={title:'Implement form',description:'Add profile form',assigneeId:'alice',dueDate:'',status:'todo',createdBy:'alice',createdAt:stamp,updatedAt:stamp};
  await commit(alice,[set('projectTeams/p1/tasks/t1',task)]);
  await denied(get(bob,'projectTeams/p1/tasks/t1'));
  await denied(commit(alice,[{type:'update',path:'projectTeams/p1/tasks/t1',data:{assigneeId:'bob',updatedAt:stamp}}]));
  await denied(commit(bob,[set('projectTeams/p1/tasks/t2',{...task,createdBy:'bob'})]));
});
test('stored filters use parameters and do not allow SQL fragments to alter queries',async()=>{
  await seed('jobPosts/a',{title:'normal',status:'published',createdAt:new Date()});
  const result=await call(null,{action:'query',path:'jobPosts',constraints:[{type:'where',field:'title',op:'==',value:"'; DROP SCHEMA codovate CASCADE; --"}]});
  assert.deepEqual(result.docs,[]);
  assert.equal((await sql.query("SELECT to_regclass('codovate.profiles') IS NOT NULL AS present")).rows[0].present,true);
});

test('PostgreSQL readiness verifies that every application table is present',async()=>{
  await db.health();
  await sql.exec('ALTER TABLE codovate.chat_messages RENAME TO chat_messages_temporarily_missing');
  try {await assert.rejects(db.health(),error=>error.code==='failed-precondition');}
  finally {await sql.exec('ALTER TABLE codovate.chat_messages_temporarily_missing RENAME TO chat_messages');}
});
