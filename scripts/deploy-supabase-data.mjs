import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { commandInvocation } from './deploy-onboarding.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
export const dataDeploymentSteps=[['npm',['--prefix','jobs-server','run','check']],['npm',['run','build']],
  ['npx',['--yes','firebase-tools@15.34.2','deploy','--project','codovate-dev','--only','functions:codovate-jobs']],
  ['npx',['--yes','firebase-tools@15.34.2','deploy','--project','codovate-dev','--only','hosting']]];
export function deploySupabaseData(run=(command,args)=>{const invocation=commandInvocation(command,args);return spawnSync(invocation.command,invocation.args,{cwd:root,stdio:'inherit',shell:false});}) {
  for(const [command,args] of dataDeploymentSteps) {const result=run(command,args);if(result.error||result.status!==0) throw new Error('Deployment stopped. The PostgreSQL application API must deploy successfully before Hosting is released.');}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const {configuredExternalApi,deployRenderApi}=await import('./deploy-render-api.mjs');
    const external=await configuredExternalApi();
    if(external)await deployRenderApi(external);else deploySupabaseData();
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
