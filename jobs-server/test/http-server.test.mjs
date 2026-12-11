import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpServer } from '../src/http-server.mjs';
const invoke=async(server,path,options={})=>fetch(`http://127.0.0.1:${server.address().port}${path}`,options);
async function withServer(run,options={}) {
  const db={runTransaction:async callback=>callback({get:async ref=>({ref:{path:ref.path},id:'alice',version:'1',data:()=>({name:'ALICE'}),exists:true})})};
  const auth={verifyIdToken:async token=>{if(token!=='real-firebase-token')throw Object.assign(new Error('invalid'),{code:'auth/invalid-id-token'});return {uid:'alice'};},getUser:async()=>({uid:'alice',email:'alice@example.com',disabled:false,customClaims:{}})};
  const server=createHttpServer({db,auth,...options}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try {await run(server);}finally {await new Promise(r=>server.close(r));}
}
const request=(data,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({data})});
test('HTTP server ignores client-supplied identity and denies unverified Firebase tokens',async()=>withServer(async server=>{
  for(const token of [undefined,'made-up-token']) {
    const res=await invoke(server,'/api/applicationData',request({action:'get',path:'users/alice',actor:{uid:'alice',admin:true}},token));
    assert.ok([401,403].includes(res.status));
  }
  const valid=await invoke(server,'/api/applicationData',request({action:'get',path:'users/alice'},'real-firebase-token'));
  assert.equal(valid.status,200);assert.equal((await valid.json()).result.data.name,'ALICE');
  const other=await invoke(server,'/api/applicationData',request({action:'get',path:'users/bob',actor:{uid:'bob',admin:true}},'real-firebase-token'));
  assert.equal(other.status,403);
}));
test('CORS allows the configured site and denies unrelated origins',async()=>withServer(async server=>{
  const allowed=await invoke(server,'/api/applicationData',{method:'OPTIONS',headers:{Origin:'https://codovate.in'}});
  assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),'https://codovate.in');
  assert.equal((await invoke(server,'/health',{headers:{Origin:'https://unrelated.example'}})).status,403);
}));
test('UploadThing mount cannot intercept application data endpoints',async()=>withServer(async server=>{
  const valid=await invoke(server,'/api/applicationData',request({action:'get',path:'users/alice'},'real-firebase-token'));
  assert.equal(valid.status,200);
},{uploadToken:'test_token_placeholder'}));
