import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, createHash } from 'node:crypto';
import { rootCertificates } from 'node:tls';
import { createRenderFile, renderFileDefaults } from './render-file-core.mjs';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const account={type:'service_account',project_id:'codovate-dev',client_email:'synthetic@codovate-dev.iam.gserviceaccount.com',private_key:privateKey};
const token=Buffer.from(JSON.stringify({apiKey:'sk_synthetic-only',appId:'synthetic-app',regions:['bom1']})).toString('base64');
const values=()=>({firebaseJson:JSON.stringify(account),certificate:rootCertificates[0],password:'synthetic-private-value',uploadToken:token});
function parseEnv(text) {return Object.fromEntries(text.trim().split('\n').map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1)];}));}
test('the file creator generates exactly the three Render variables from private local inputs',async()=>{
  const fields=parseEnv(await createRenderFile(values()));
  assert.deepEqual(Object.keys(fields),['CODOVATE_POSTGRES_CONFIG','FIREBASE_SERVICE_ACCOUNT_JSON','UPLOADTHING_TOKEN']);
  assert.deepEqual(JSON.parse(fields.FIREBASE_SERVICE_ACCOUNT_JSON),account);
  assert.deepEqual(JSON.parse(fields.CODOVATE_POSTGRES_CONFIG),{...renderFileDefaults,password:values().password,ca:rootCertificates[0].trim()});
  assert.equal(fields.UPLOADTHING_TOKEN,token);
});
test('password punctuation cannot become dotenv comments or variable expansion',async()=>{
  const password='a#b$HOME${OTHER}c\'d"e\\f\ng';
  const text=await createRenderFile({...values(),password});
  assert.equal(text.includes('#'),false);assert.equal(text.includes('$'),false);assert.equal(text.trim().split('\n').length,3);
  assert.equal(JSON.parse(parseEnv(text).CODOVATE_POSTGRES_CONFIG).password,password);
});
test('wrong project, browser configuration and damaged private keys are rejected before download',async()=>{
  for(const data of [{...account,project_id:'other-project'},{apiKey:'browser-config'},{...account,private_key:'invalid'}])
    await assert.rejects(createRenderFile({...values(),firebaseJson:JSON.stringify(data)}),/Firebase/);
});
test('missing or incorrect certificate, password and old UploadThing keys have useful guidance',async()=>{
  await assert.rejects(createRenderFile({...values(),certificate:'C:\\Downloads\\certificate.crt'}),/certificate/);
  await assert.rejects(createRenderFile({...values(),password:''}),/password/);
  await assert.rejects(createRenderFile({...values(),uploadToken:'sk_old-private-key'}),/full server token/);
});
test('generated HTML is self-contained, enforces no network connections and matches its CSP script hash',()=>{
  const html=readFileSync(new URL('../docs/Create-Render-File.html',import.meta.url),'utf8');
  assert.match(html,/connect-src 'none'/);assert.match(html,/form-action 'none'/);
  assert.equal(/<script[^>]+src=|<link[^>]+href=/.test(html),false);
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const digest=createHash('sha256').update(script).digest('base64');assert.ok(html.includes(`script-src 'sha256-${digest}'`));
  assert.equal(html.includes(values().password),false);assert.equal(html.includes(privateKey),false);
  assert.equal(/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest/.test(script),false);
});
test('the checked-in helper embeds the current shared builder and browser handlers',()=>{
  const html=readFileSync(new URL('../docs/Create-Render-File.html',import.meta.url),'utf8');
  const core=readFileSync(new URL('./render-file-core.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
  const ui=readFileSync(new URL('./render-file-ui.js',import.meta.url),'utf8');
  assert.ok(html.includes(core));assert.ok(html.includes(ui));
});
