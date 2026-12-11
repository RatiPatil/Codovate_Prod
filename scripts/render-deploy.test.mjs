import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { externalApiUrl, savedApiUrl, saveApiUrl, externalHostingConfig, checkExternalApi } from './render-deploy-core.mjs';
import { renderEnvironment } from './render-env-core.mjs';
const origin='https://codovate-api-test.onrender.com';
function result(body,ok=true,allowed='https://codovate.in') {return {ok,headers:new Headers({'access-control-allow-origin':allowed}),json:async()=>body};}
const ready={service:'codovate-application-api',apiVersion:1,ready:true};
const community={result:{path:'publicStats/community',data:{registeredStudents:2}}};
test('only a secure API origin can be persisted to the browser build',()=>{
  assert.equal(externalApiUrl(origin+'/'),origin);
  for(const value of ['http://example.com','https://alice:secret@example.com','https://example.com/api','https://example.com?q=token','https://example.com/#secret','not a url']) assert.throws(()=>externalApiUrl(value));
});
test('external Hosting configuration preserves the SPA and headers without Functions or data deployment',()=>{
  const original=JSON.parse(readFileSync(new URL('../firebase.json',import.meta.url)));
  const next=externalHostingConfig(original);
  assert.deepEqual(next.hosting.headers,original.hosting.headers);
  assert.deepEqual(next.hosting.rewrites,[{source:'**',destination:'/index.html'}]);
  assert.equal('functions' in next,false);assert.equal('firestore' in next,false);
  assert.equal(original.hosting.rewrites.length,3);
});
test('a healthy data API must pass readiness, real data read and origin checks before cutover',async()=>{
  const requests=[];
  await checkExternalApi(origin,async(url,options)=>{requests.push({url,options});return result(requests.length===1?ready:community);});
  assert.equal(requests[0].url,origin+'/health');
  assert.equal(requests[1].options.headers.Origin,'https://codovate.in');
  assert.deepEqual(JSON.parse(requests[1].options.body),{data:{action:'get',path:'publicStats/community'}});
  assert.equal('Authorization' in requests[1].options.headers,false);
});
test('unready or unrelated APIs never reach the data-read stage',async()=>{
  for(const response of [result(ready,false),result({...ready,ready:false}),result({...ready,apiVersion:2}),result({service:'another-app'})]) {
    let requests=0;
    await assert.rejects(checkExternalApi(origin,async()=>{requests++;return response;}));assert.equal(requests,1);
  }
});
test('missing CORS permissions or a malformed target record blocks Hosting deployment',async()=>{
  for(const response of [result(community,true,'https://another.example'),result({error:{code:'internal'}}),result({result:{path:'publicStats/community',data:null}})]) {
    let requests=0;await assert.rejects(checkExternalApi(origin,async()=>++requests===1?result(ready):response));
  }
});
test('API persistence keeps other local Firebase settings and never stores server credentials',()=>{
  const original='# Sign-in config\r\nVITE_FIREBASE_PROJECT_ID=codovate-dev\r\nVITE_API_BASE_URL="https://old.example"\r\nVITE_FIREBASE_APP_ID=public-app-id\r\n';
  const next=saveApiUrl(original,origin);
  assert.equal(savedApiUrl(next),origin);assert.ok(next.includes('VITE_FIREBASE_APP_ID=public-app-id'));assert.ok(next.includes('VITE_FIREBASE_PROJECT_ID=codovate-dev'));assert.equal(next.includes('old.example'),false);assert.equal(next.includes('PGPASSWORD'),false);
});
const env={PGHOST:'aws-1-ap-south-1.pooler.supabase.com',PGUSER:'postgres.synthetic-project',PGPASSWORD:'synthetic-db-value',UPLOADTHING_TOKEN:'synthetic-upload-token'};
const account={type:'service_account',project_id:'codovate-dev',client_email:'synthetic@codovate-dev.iam.gserviceaccount.com',private_key:'-----BEGIN PRIVATE KEY-----\nsynthetic-only\n-----END PRIVATE KEY-----\n'};
const ca='-----BEGIN CERTIFICATE-----\nsynthetic-only\n-----END CERTIFICATE-----\n';
test('local Render file preserves JSON/PEM newline escaping without writing browser secrets',()=>{
  const text=renderEnvironment(env,ca,account),lines=text.trim().split('\n');assert.equal(lines.length,3);
  const values=Object.fromEntries(lines.map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1)];}));
  assert.deepEqual(JSON.parse(values.FIREBASE_SERVICE_ACCOUNT_JSON),account);
  const db=JSON.parse(values.CODOVATE_POSTGRES_CONFIG);assert.equal(db.ca,ca);assert.equal(db.password,env.PGPASSWORD);assert.equal(db.host,env.PGHOST);
  assert.equal(Object.keys(values).some(k=>k.startsWith('VITE_')),false);
});
test('local preparation rejects a wrong Firebase project or missing credentials',()=>{
  assert.throws(()=>renderEnvironment(env,ca,{...account,project_id:'other-project'}));
  assert.throws(()=>renderEnvironment({...env,PGPASSWORD:''},ca,account));
  assert.throws(()=>renderEnvironment({...env,UPLOADTHING_TOKEN:''},ca,account));
});
test('the Render blueprint uses a free Node API and requests secret values without embedding them',()=>{
  const text=readFileSync(new URL('../render.yaml',import.meta.url),'utf8');
  assert.match(text,/rootDir: jobs-server/);assert.match(text,/plan: free/);assert.match(text,/healthCheckPath: \/health/);
  for(const name of ['CODOVATE_POSTGRES_CONFIG','FIREBASE_SERVICE_ACCOUNT_JSON','UPLOADTHING_TOKEN'])assert.match(text,new RegExp(`key: ${name}\\n\\s+sync: false`));
});
