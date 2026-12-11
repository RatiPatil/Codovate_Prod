import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpServer, renderCallbackUrl } from '../src/http-server.mjs';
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
test('Render readiness fails closed when PostgreSQL is unavailable and can recover',async()=>{
  let available=false,checks=0;
  await withServer(async server=>{
    const failed=await invoke(server,'/health');assert.equal(failed.status,503);assert.deepEqual(await failed.json(),{service:'codovate-application-api',apiVersion:1,ready:false});
    available=true;
    const recovered=await invoke(server,'/health');assert.equal(recovered.status,200);assert.equal((await recovered.json()).ready,true);
    await invoke(server,'/health');assert.equal(checks,2);
  },{db:{health:async()=>{checks++;if(!available)throw new Error('provider details must not be disclosed');}}});
});
test('Render readiness coalesces parallel database probes',async()=>{
  let checks=0;
  await withServer(async server=>{
    const responses=await Promise.all(Array.from({length:5},()=>invoke(server,'/health')));
    assert.ok(responses.every(res=>res.status===200));assert.equal(checks,1);
  },{db:{health:async()=>{checks++;}}});
});

test('UploadThing uses the assigned Render URL without an example hostname or manual callback secret',()=>{
  assert.equal(renderCallbackUrl({RENDER_EXTERNAL_URL:'https://codovate-api-123.onrender.com'}),'https://codovate-api-123.onrender.com/api/jobs-uploads');
  assert.equal(renderCallbackUrl({RENDER_EXTERNAL_URL:'https://codovate-api-123.onrender.com',JOBS_UPLOAD_CALLBACK_URL:'https://api.example.com/api/jobs-uploads'}),'https://api.example.com/api/jobs-uploads');
  for(const value of ['http://api.example.com/api/jobs-uploads','https://api.example.com/other','https://user:secret@example.com/api/jobs-uploads'])assert.throws(()=>renderCallbackUrl({JOBS_UPLOAD_CALLBACK_URL:value}));
});
test('malformed startup secrets fail without echoing their contents to Render logs',async()=>{
  const {spawnSync}=await import('node:child_process');
  const sensitive='synthetic-private-sentinel-must-not-be-logged';
  const result=spawnSync(process.execPath,[new URL('../src/http-server.mjs',import.meta.url).pathname],{encoding:'utf8',timeout:5000,env:{...process.env,RENDER:'true',UPLOADTHING_TOKEN:'synthetic-token',FIREBASE_SERVICE_ACCOUNT_JSON:sensitive}});
  assert.equal(result.status,1);assert.match(result.stderr,/API could not start/);assert.equal((result.stdout+result.stderr).includes(sensitive),false);
});

test('cross-origin UploadThing events allow SDK tracing headers on every file route',async()=>withServer(async server=>{
  const headers=['authorization','content-type','x-uploadthing-package','x-uploadthing-version','b3','traceparent'];
  for(const origin of ['https://codovate.in','https://www.codovate.in']) {
    for(const slug of ['profileAvatar','profileBanner','resume','employerLogo','employerBanner','applicantAvatar']) {
      const response=await invoke(server,`/api/jobs-uploads?slug=${slug}&actionType=upload`,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':headers.join(',')}});
      assert.equal(response.status,204);assert.equal(response.headers.get('access-control-allow-origin'),origin);
      const allowed=response.headers.get('access-control-allow-headers').toLowerCase().split(',').map(v=>v.trim());
      for(const header of headers)assert.ok(allowed.includes(header),`UploadThing header must be allowed: ${header}`);
    }
  }
}));
test('allowing upload tracing headers does not allow unrelated origins or unauthenticated uploads',async()=>withServer(async server=>{
  const payload={files:[{name:'synthetic.png',size:10,type:'image/png',lastModified:0}],input:null};
  const headers={'Content-Type':'application/json','b3':'synthetic-trace','traceparent':'synthetic-trace','x-uploadthing-package':'uploadthing/client','x-uploadthing-version':'7.7.4'};
  const wrongOrigin=await invoke(server,'/api/jobs-uploads?slug=profileAvatar&actionType=upload',{method:'OPTIONS',headers:{Origin:'https://unrelated.example','Access-Control-Request-Headers':'b3,traceparent'}});
  assert.equal(wrongOrigin.status,403);
  const unauthorized=await invoke(server,'/api/jobs-uploads?slug=profileAvatar&actionType=upload',{method:'POST',headers:{...headers,Origin:'https://codovate.in'},body:JSON.stringify(payload)});
  assert.equal(unauthorized.status,403);
},{uploadToken:'test_token_placeholder'}));
