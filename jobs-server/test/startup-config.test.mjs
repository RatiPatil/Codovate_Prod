import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { rootCertificates } from 'node:tls';
import { standaloneConfiguration, StartupConfigurationError, startupDiagnostics, renderCallbackUrl, readinessDiagnostic } from '../src/startup-config.mjs';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const account={type:'service_account',project_id:'codovate-dev',client_email:'synthetic@codovate-dev.iam.gserviceaccount.com',private_key:privateKey};
const postgres={host:'aws-1-ap-south-1.pooler.supabase.com',user:'postgres.synthetic-project',password:'synthetic-private-password',port:5432,database:'postgres',ca:rootCertificates[0]};
const token=Buffer.from(JSON.stringify({apiKey:'sk_synthetic-only',appId:'synthetic-only',regions:['bom1']})).toString('base64');
const env=()=>({RENDER:'true',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify(account),CODOVATE_POSTGRES_CONFIG:JSON.stringify(postgres),UPLOADTHING_TOKEN:token,RENDER_EXTERNAL_URL:'https://codovate-api-test.onrender.com',PORT:'10000'});
const failures=value=>{try{standaloneConfiguration(value);assert.fail('Expected configuration failure');}catch(error){assert.ok(error instanceof StartupConfigurationError);return startupDiagnostics(error,'configuration').join('\n');}};
test('valid Render configuration keeps Firebase identity, verified TLS configuration and the real callback URL',()=>{
  const actual=standaloneConfiguration(env());
  assert.equal(actual.port,10000);assert.equal(actual.account.private_key,privateKey);assert.equal(actual.uploadToken,token);assert.equal(actual.callbackUrl,'https://codovate-api-test.onrender.com/api/jobs-uploads');
  assert.equal(JSON.parse(actual.postgresConfig).ca,rootCertificates[0]);
});
test('missing variables are all named without needing repeated redeploys to discover each one',()=>{
  const text=failures({RENDER:'true',RENDER_EXTERNAL_URL:'https://api.example.com'});
  for(const key of ['FIREBASE_SERVICE_ACCOUNT_JSON','CODOVATE_POSTGRES_CONFIG','UPLOADTHING_TOKEN'])assert.ok(text.includes(key+': missing'));
});
test('pasting a file path or entire env assignment gets a safe JSON correction hint',()=>{
  for(const value of ['C:\\Downloads\\private-file.json','FIREBASE_SERVICE_ACCOUNT_JSON={not-json}']) {
    const text=failures({...env(),FIREBASE_SERVICE_ACCOUNT_JSON:value});assert.match(text,/FIREBASE_SERVICE_ACCOUNT_JSON: invalid JSON/);assert.equal(text.includes(value),false);
  }
});
test('double-encoded JSON and wrong project configurations are identified',()=>{
  assert.match(failures({...env(),FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify(JSON.stringify(account))}),/expected a JSON object/);
  assert.match(failures({...env(),FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({...account,project_id:'other-project'})}),/configured Firebase project/);
});
test('private key newline escapes are normalized and malformed keys never leak',()=>{
  const escaped={...account,private_key:privateKey.replaceAll('\n','\\n')};
  assert.equal(standaloneConfiguration({...env(),FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify(escaped)}).account.private_key,privateKey);
  const sensitive='synthetic-private-key-must-not-be-logged';
  const text=failures({...env(),FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({...account,private_key:sensitive})});assert.match(text,/private_key: invalid RSA PEM/);assert.equal(text.includes(sensitive),false);
});
test('PostgreSQL format and certificate errors identify fields without printing values',()=>{
  assert.match(failures({...env(),CODOVATE_POSTGRES_CONFIG:'null'}),/expected a JSON object/);
  assert.match(failures({...env(),CODOVATE_POSTGRES_CONFIG:JSON.stringify({...postgres,password:{value:'not-a-string'}})}),/host, user, password and port/);
  assert.match(failures({...env(),CODOVATE_POSTGRES_CONFIG:JSON.stringify({...postgres,host:'https://not-a-host.example'})}),/host, user, password and port/);
  const text=failures({...env(),CODOVATE_POSTGRES_CONFIG:JSON.stringify({...postgres,ca:'C:\\Downloads\\certificate.crt'})});assert.match(text,/CODOVATE_POSTGRES_CONFIG.ca: invalid certificate/);assert.equal(text.includes(postgres.password),false);
});
test('old UploadThing API keys, quoted tokens and variable assignments are rejected safely',()=>{
  for(const value of ['sk_synthetic-private-old-key',JSON.stringify(token),'UPLOADTHING_TOKEN='+token]) {
    const text=failures({...env(),UPLOADTHING_TOKEN:value});assert.match(text,/UPLOADTHING_TOKEN: invalid format/);assert.equal(text.includes(value),false);
  }
});
test('Render hostname can supply the callback when its full URL is unavailable',()=>{
  assert.equal(renderCallbackUrl({RENDER_EXTERNAL_HOSTNAME:'codovate-api-test.onrender.com'}),'https://codovate-api-test.onrender.com/api/jobs-uploads');
});
test('invalid origin, callback and port settings have field-specific safe diagnostics',()=>{
  const text=failures({...env(),ALLOWED_ORIGINS:'"https://codovate.in"',JOBS_UPLOAD_CALLBACK_URL:'http://api.example.com/wrong',PORT:'bad'});
  for(const key of ['ALLOWED_ORIGINS','JOBS_UPLOAD_CALLBACK_URL','PORT'])assert.ok(text.includes(key+':'));
});
test('provider and parser errors are never copied into startup logs',()=>{
  const sensitive='synthetic-provider-secret-must-not-be-logged';
  for(const stage of ['firebase','postgres','uploads','listen','configuration','unknown'])assert.equal(startupDiagnostics(new Error(sensitive),stage).join('\n').includes(sensitive),false);
});

test('database readiness logs explain known failures without including raw provider messages or unknown codes',()=>{
  const sensitive='synthetic-sensitive-provider-value';
  assert.match(readinessDiagnostic({code:'28P01',message:sensitive}),/authentication failed/);
  assert.match(readinessDiagnostic({code:'SELF_SIGNED_CERT_IN_CHAIN',message:sensitive}),/CA certificate/);
  assert.equal(readinessDiagnostic({code:sensitive,message:sensitive}).includes(sensitive),false);
});
