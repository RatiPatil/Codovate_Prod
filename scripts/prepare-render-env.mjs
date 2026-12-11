// Creates an ignored file on the operator's PC. No secrets are sent to GitHub,
// Firebase Secret Manager or chat, and no authentication accounts are modified.
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { renderEnvironment } from './render-env-core.mjs';
const output=new URL('../jobs-server/.env.render.local',import.meta.url);
try {
  if(process.argv.length!==2) throw new Error('Run without arguments; supply credentials using local environment variables.');
  if(!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS to your downloaded Firebase service-account JSON file.');
  if(!process.env.PGSSLROOTCERT) throw new Error('Set PGSSLROOTCERT to your downloaded Supabase certificate.');
  const ca=await readFile(process.env.PGSSLROOTCERT,'utf8');
  const account=JSON.parse((await readFile(process.env.GOOGLE_APPLICATION_CREDENTIALS,'utf8')).replace(/^\uFEFF/,''));
  const text=renderEnvironment(process.env,ca,account);
  // Tighten an existing file as well, since writeFile mode applies only on create.
  await chmod(output,0o600).catch(error=>{if(error.code!=='ENOENT')throw error;});
  await writeFile(output,text,{mode:0o600});
  console.log('Created jobs-server/.env.render.local. Import its three values into Render Environment. Keep this file private; do not commit or share it.');
} catch(error) {
  const safe=/^(Set |Use the |Select |Run without|A secret)/.test(error.message||'');
  console.error(safe?error.message:'Could not prepare the private Render file. Check the local certificate, service-account file and environment values.');process.exitCode=1;
}
