import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { commandInvocation } from './deploy-onboarding.mjs';
import { externalApiUrl, savedApiUrl, saveApiUrl, externalHostingConfig, checkExternalApi } from './render-deploy-core.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const localEnv=new URL('../frontend/.env.local',import.meta.url);
export async function configuredExternalApi(env=process.env) {
  if(Object.hasOwn(env,'VITE_API_BASE_URL'))return env.VITE_API_BASE_URL.trim();
  return savedApiUrl(await readFile(localEnv,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;}));
}
export async function deployRenderApi(value) {
  const api=externalApiUrl(value), configFile=resolve(root,`.firebase-render-${randomUUID()}.json`);
  console.log('Checking the Render API and Supabase before releasing Hosting. A sleeping free service can take about a minute to start.');
  await checkExternalApi(api);
  const config=JSON.parse(await readFile(new URL('../firebase.json',import.meta.url),'utf8'));
  await writeFile(configFile,JSON.stringify(externalHostingConfig(config),null,2)+'\n');
  const run=(command,args)=>{
    const invocation=commandInvocation(command,args);
    const result=spawnSync(invocation.command,invocation.args,{cwd:root,stdio:'inherit',shell:false,env:{...process.env,VITE_API_BASE_URL:api}});
    if(result.error||result.status!==0)throw new Error('Render website deployment stopped. Resolve the failed build or Hosting step before retrying.');
  };
  try {
    run('npm',['run','build']);
    run('npx',['--yes','firebase-tools@15.34.2','deploy','--project','codovate-dev','--only','hosting','--config',configFile]);
    // Read after deploy to preserve any unrelated local edits made during build.
    const previous=await readFile(localEnv,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
    await writeFile(localEnv,saveApiUrl(previous,api));
    console.log('Hosting released with the Render API. Future npm run deploy commands reuse this URL. No Firebase Functions or Secret Manager deployment was attempted.');
  } finally {await rm(configFile,{force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const args=process.argv.slice(2);
    if(args.some(arg=>!arg.startsWith('--api-url='))||args.length>1)throw new Error('Use --api-url=https://YOUR-SERVICE.onrender.com.');
    await deployRenderApi(args[0]?.slice('--api-url='.length)||await configuredExternalApi());
  } catch(error) {console.error(error.message||'Render deployment could not complete.');process.exitCode=1;}
}
