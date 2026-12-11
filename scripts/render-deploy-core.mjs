export function externalApiUrl(value) {
  let url;
  try {url=new URL(value);} catch {throw new Error('Supply the public Render API URL with --api-url=https://YOUR-SERVICE.onrender.com.');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/') throw new Error('Use an HTTPS API origin without credentials, query parameters or a path.');
  return url.origin;
}
export function savedApiUrl(text='') {
  const match=[...text.matchAll(/^\s*(?:export\s+)?VITE_API_BASE_URL\s*=\s*([^\r\n]*)/gm)].at(-1);
  if(!match)return '';
  return match[1].trim().replace(/^(['"])(.*)\1$/,'$2');
}
export function saveApiUrl(text,url) {
  const without=text.replace(/^\s*(?:export\s+)?VITE_API_BASE_URL\s*=[^\r\n]*(?:\r?\n|$)/gm,'');
  return `${without.replace(/\s*$/,'')}\nVITE_API_BASE_URL=${externalApiUrl(url)}\n`;
}
export function externalHostingConfig(config) {
  const hosting=config.hosting;
  if(!hosting||Array.isArray(hosting)||!hosting.public) throw new Error('Expected one existing Hosting site.');
  return {hosting:{...hosting,rewrites:(hosting.rewrites||[]).filter(rule=>!rule.function&&!rule.run)}};
}
export async function checkExternalApi(api,fetcher=fetch) {
  const headers={Origin:'https://codovate.in'};
  const health=await fetcher(`${api}/health`,{headers,redirect:'error',signal:AbortSignal.timeout(90000)});
  if(!health.ok) throw new Error('The Render API is not ready. Check its server secrets and PostgreSQL connectivity before deploying the website.');
  const status=await health.json();
  if(status.service!=='codovate-application-api'||status.apiVersion!==1||status.ready!==true) throw new Error('The URL does not expose the ready Codovate PostgreSQL API.');
  const result=await fetcher(`${api}/api/applicationData`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(30000),body:JSON.stringify({data:{action:'get',path:'publicStats/community'}})});
  if(!result.ok||result.headers.get('access-control-allow-origin')!==headers.Origin) throw new Error('The Render data API or Codovate origin configuration is not ready.');
  const payload=await result.json();
  if(payload.error||payload.result?.path!=='publicStats/community'||!Number.isInteger(payload.result?.data?.registeredStudents)) throw new Error('The Render API did not return the Supabase community record.');
}
