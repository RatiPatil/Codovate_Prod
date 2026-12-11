import { createPrivateKey, X509Certificate } from 'node:crypto';
import { databaseConfig } from './postgres/store.mjs';

export class StartupConfigurationError extends Error {
  constructor(issues) { super('The server environment needs correction.'); this.issues=issues; }
}
const pem=value=>value.replace(/\\r\\n/g,'\n').replace(/\\n/g,'\n');
function jsonSetting(env,name,issues,required=true) {
  const raw=env[name]?.trim();
  if(!raw) {if(required)issues.push(`${name}: missing. Add this variable in Render Environment.`);return;}
  let parsed;
  try {parsed=JSON.parse(raw);} catch {
    issues.push(`${name}: invalid JSON. Paste only the complete JSON value, without the variable name, a file path or Markdown backticks.`);return;
  }
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) {
    issues.push(`${name}: expected a JSON object. Remove any extra surrounding quotes or JSON encoding.`);return;
  }
  return parsed;
}
export function renderCallbackUrl(env) {
  const external=env.RENDER_EXTERNAL_URL || (env.RENDER_EXTERNAL_HOSTNAME?`https://${env.RENDER_EXTERNAL_HOSTNAME}`:'');
  const value=env.JOBS_UPLOAD_CALLBACK_URL || (external ? `${external.replace(/\/$/,'')}/api/jobs-uploads` : '');
  let url;
  try {url=new URL(value);} catch {throw new Error('Configure the public upload callback URL.');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/api/jobs-uploads') throw new Error('Configure an HTTPS upload callback URL ending in /api/jobs-uploads.');
  return url.href;
}
export function standaloneConfiguration(env) {
  const issues=[],render=!!env.RENDER;
  const firebaseProjectId=env.FIREBASE_PROJECT_ID?.trim()||'codovate-dev';
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(firebaseProjectId)) issues.push('FIREBASE_PROJECT_ID: use the Firebase project ID without quotes or a URL.');
  const account=jsonSetting(env,'FIREBASE_SERVICE_ACCOUNT_JSON',issues,render);
  if(account) {
    if(account.type!=='service_account'||account.project_id!==firebaseProjectId||typeof account.client_email!=='string'||!account.client_email.endsWith(`@${firebaseProjectId}.iam.gserviceaccount.com`))
      issues.push('FIREBASE_SERVICE_ACCOUNT_JSON: use the downloaded service-account JSON for the configured Firebase project; a web app config or publishable key will not work.');
    if(typeof account.private_key!=='string'||!account.private_key.trim()) issues.push('FIREBASE_SERVICE_ACCOUNT_JSON.private_key: missing. Copy the complete downloaded service-account JSON.');
    else {
      account.private_key=pem(account.private_key);
      try {if(createPrivateKey(account.private_key).asymmetricKeyType!=='rsa')throw new Error();}
      catch {issues.push('FIREBASE_SERVICE_ACCOUNT_JSON.private_key: invalid RSA PEM key. Preserve the complete BEGIN/END lines and newline escapes from the downloaded file.');}
    }
  }
  const postgres=jsonSetting(env,'CODOVATE_POSTGRES_CONFIG',issues);
  if(postgres) {
    if(typeof postgres.ca==='string') {
      postgres.ca=pem(postgres.ca);
      try {new X509Certificate(postgres.ca);} catch {issues.push('CODOVATE_POSTGRES_CONFIG.ca: invalid certificate. Paste certificate contents, not a local certificate filename.');}
    } else if(postgres.ca!==undefined) issues.push('CODOVATE_POSTGRES_CONFIG.ca: expected certificate contents as a string.');
    try {databaseConfig(JSON.stringify(postgres));} catch {issues.push('CODOVATE_POSTGRES_CONFIG: check the Supabase host, user, password and port fields in the JSON object.');}
  }
  const uploadToken=env.UPLOADTHING_TOKEN?.trim()||'';
  if(!uploadToken&&render) issues.push('UPLOADTHING_TOKEN: missing. Add the server token from your UploadThing dashboard.');
  if(uploadToken) {
    try {
      if(!/^[A-Za-z0-9+/_=-]+$/.test(uploadToken))throw new Error();
      const token=JSON.parse(Buffer.from(uploadToken,'base64').toString('utf8'));
      if(typeof token.apiKey!=='string'||!token.apiKey.startsWith('sk_')||typeof token.appId!=='string'||!token.appId.trim()||!Array.isArray(token.regions)||!token.regions.length||token.regions.some(region=>typeof region!=='string'||!region.trim()))throw new Error();
    } catch {issues.push('UPLOADTHING_TOKEN: invalid format. Use the full UploadThing v7 server token, without UPLOADTHING_TOKEN=, extra quotes, or an old standalone sk_ API key.');}
  }
  let callbackUrl;
  try {callbackUrl=renderCallbackUrl(env);} catch {issues.push('JOBS_UPLOAD_CALLBACK_URL: set an HTTPS URL ending in /api/jobs-uploads, or use the automatic Render public URL.');}
  const origins=(env.ALLOWED_ORIGINS||'https://codovate.in,https://www.codovate.in').split(',').map(origin=>origin.trim()).filter(Boolean);
  if(!origins.length||origins.some(origin=>{try{const url=new URL(origin);return url.protocol!=='https:'||url.origin!==origin;}catch{return true;}}))
    issues.push('ALLOWED_ORIGINS: use comma-separated HTTPS origins without quotes, trailing slashes or paths.');
  const port=Number(env.PORT||3001);
  if(!Number.isInteger(port)||port<1||port>65535)issues.push('PORT: expected a port number between 1 and 65535.');
  if(issues.length)throw new StartupConfigurationError(issues);
  return {firebaseProjectId,account,postgresConfig:JSON.stringify(postgres),uploadToken,callbackUrl,origins,port};
}
const stages={
  configuration:'Check the named environment settings above.',
  firebase:'Firebase Admin credential initialization failed. Check FIREBASE_SERVICE_ACCOUNT_JSON.',
  postgres:'PostgreSQL client configuration failed. Check CODOVATE_POSTGRES_CONFIG.',
  uploads:'Upload service initialization failed. Check UPLOADTHING_TOKEN and the public callback URL.',
  listen:'The HTTP listener could not start. Check Render PORT and service settings.',
};
export function startupDiagnostics(error,stage) {
  // Only our static diagnostics are permitted in logs. Provider/parser errors
  // may contain credentials and must never be stringified or interpolated.
  return error instanceof StartupConfigurationError?error.issues:[stages[stage]||'Check the server environment settings.'];
}

export function readinessDiagnostic(error) {
  const messages={
    '28P01':'Database authentication failed. Recheck the Supabase password and pooler username in CODOVATE_POSTGRES_CONFIG.',
    '42501':'The database login lacks permission to access the application schema.',
    'failed-precondition':'Required application tables are missing or inaccessible. Check the selected database and schema setup.',
    SELF_SIGNED_CERT_IN_CHAIN:'TLS verification failed. Include the downloaded Supabase CA certificate contents in CODOVATE_POSTGRES_CONFIG.ca.',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE:'TLS verification failed. Check the downloaded Supabase CA certificate contents.',
    CERT_HAS_EXPIRED:'A TLS certificate has expired. Check the Supabase certificate configuration.',
    ERR_TLS_CERT_ALTNAME_INVALID:'TLS hostname verification failed. Use the Supabase database host that matches its certificate.',
    ENOTFOUND:'The Supabase database hostname could not be resolved. Check the host field.',
    ECONNREFUSED:'The Supabase database connection was refused. Check the pooler host and port.',
    ENETUNREACH:'The database network is unreachable. Use the Supabase IPv4-compatible pooler.',
    ETIMEDOUT:'The database connection timed out. Check database availability and network access.',
  };
  return Object.hasOwn(messages,error?.code)?messages[error.code]:'PostgreSQL readiness failed. Check the private connection settings, CA certificate and database availability.';
}
