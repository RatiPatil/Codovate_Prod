// Browser and Node-compatible file builder. No network or persistent storage.
export const renderFileDefaults=Object.freeze({host:'aws-1-ap-south-1.pooler.supabase.com',port:5432,database:'postgres',user:'postgres.ejquyezrtsxjgqddluda'});
const safeJson=value=>JSON.stringify(value).replace(/[#$]/g,char=>`\\u${char.charCodeAt(0).toString(16).padStart(4,'0')}`);
export async function createRenderFile({firebaseJson,certificate,password,uploadToken}) {
  let account;
  try {account=JSON.parse(firebaseJson.replace(/^\uFEFF/,''));} catch {throw new Error('Choose the downloaded Firebase key JSON file.');}
  if(!account||account.type!=='service_account'||account.project_id!=='codovate-dev'||typeof account.client_email!=='string'||!account.client_email.endsWith('@codovate-dev.iam.gserviceaccount.com')||typeof account.private_key!=='string')
    throw new Error('Choose the Firebase service-account key for codovate-dev, downloaded from Project settings → Service accounts.');
  account.private_key=account.private_key.replace(/\\r\\n/g,'\n').replace(/\\n/g,'\n');
  const privateMatch=account.private_key.match(/^\s*-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/);
  if(!privateMatch)throw new Error('The Firebase key file has an invalid private key. Download a complete service-account JSON file.');
  try {
    const bytes=Uint8Array.from(atob(privateMatch[1].replace(/\s/g,'')),char=>char.charCodeAt(0));
    await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  } catch {throw new Error('The Firebase private key could not be read. Open this downloaded helper directly in Chrome and choose a valid key file.');}
  const ca=certificate.replace(/^\uFEFF/,'').trim();
  if(!/^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----\s*$/.test(ca))
    throw new Error('Choose the downloaded Supabase certificate prod-ca-2021.crt.');
  if(typeof password!=='string'||!password)throw new Error('Enter the Supabase database password you used when the database setup succeeded.');
  const token=typeof uploadToken==='string'?uploadToken.trim():'';
  try {
    if(!/^[A-Za-z0-9+/_=-]+$/.test(token))throw new Error();
    const parsed=JSON.parse(atob(token.replace(/-/g,'+').replace(/_/g,'/')));
    if(typeof parsed.apiKey!=='string'||!parsed.apiKey.startsWith('sk_')||typeof parsed.appId!=='string'||!parsed.appId.trim()||!Array.isArray(parsed.regions)||!parsed.regions.length||parsed.regions.some(v=>typeof v!=='string'||!v.trim()))throw new Error();
  } catch {throw new Error('Paste the full server token from UploadThing → your app → API Keys. An older sk_ API key by itself will not work.');}
  const values={CODOVATE_POSTGRES_CONFIG:safeJson({...renderFileDefaults,password,ca}),FIREBASE_SERVICE_ACCOUNT_JSON:safeJson(account),UPLOADTHING_TOKEN:token};
  return Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n')+'\n';
}
