import { migrationDatabaseConfig } from './migration-readiness-core.mjs';
export function renderEnvironment(env, ca, account) {
  const config=migrationDatabaseConfig(env);
  if(typeof ca!=='string'||!ca.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Select the downloaded Supabase CA certificate.');
  if(!account||account.type!=='service_account'||account.project_id!=='codovate-dev'||typeof account.client_email!=='string'||!account.client_email.endsWith('@codovate-dev.iam.gserviceaccount.com')||typeof account.private_key!=='string'||!account.private_key.includes('-----BEGIN PRIVATE KEY-----'))
    throw new Error('Select a Firebase Admin service-account JSON file for codovate-dev.');
  if(typeof env.UPLOADTHING_TOKEN!=='string'||!env.UPLOADTHING_TOKEN.trim()||/[\r\n#]/.test(env.UPLOADTHING_TOKEN)) throw new Error('Set your UploadThing server token locally.');
  const values={
    CODOVATE_POSTGRES_CONFIG:JSON.stringify({host:config.host,port:config.port,user:config.user,password:config.password,database:config.database,ca}),
    FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify(account),
    UPLOADTHING_TOKEN:env.UPLOADTHING_TOKEN.trim(),
  };
  // Render's .env importer accepts unquoted single-line JSON. Quoting the JSON
  // again would corrupt the escaped PEM newlines. Never emit literal multiline
  // values or comments inside the secret assignments.
  if(Object.values(values).some(value=>/[\r\n#]/.test(value))) throw new Error('A secret cannot be represented safely in this environment file. Set it directly in Render.');
  return Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n')+'\n';
}
