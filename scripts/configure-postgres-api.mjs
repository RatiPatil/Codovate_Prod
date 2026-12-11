// Run via npm so the Windows-safe npm/npx executable resolver is available.
// The local database password and CA are sent to Secret Manager, never Hosting.
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { migrationDatabaseConfig } from './migration-readiness-core.mjs';
import { commandInvocation } from './deploy-onboarding.mjs';
if(process.argv.length!==3||process.argv[2]!=='--apply') throw new Error('Use npm run data:configure -- --apply to configure the PostgreSQL API secret.');
let directory,client;
try {
  const config=migrationDatabaseConfig(process.env);
  if(process.env.PGSSLROOTCERT) config.ssl.ca=await readFile(process.env.PGSSLROOTCERT,'utf8');
  client=new pg.Client(config);await client.connect();
  const ready=(await client.query("SELECT to_regclass('codovate.profiles') IS NOT NULL AS ready")).rows[0].ready;
  if(!ready) throw new Error('Apply the fresh Supabase schema first.');
  await client.end();client=null;
  directory=await mkdtemp(join(tmpdir(),'codovate-postgres-'));
  const file=join(directory,'config.json');
  await writeFile(file,JSON.stringify({host:config.host,port:config.port,user:config.user,password:config.password,database:config.database,...(config.ssl.ca?{ca:config.ssl.ca}:{})}),{mode:0o600});
  const invocation=commandInvocation('npx',['--yes','firebase-tools@15.34.2','functions:secrets:set','CODOVATE_POSTGRES_CONFIG','--project','codovate-dev','--data-file',file]);
  const result=spawnSync(invocation.command,invocation.args,{stdio:'inherit',shell:false});
  if(result.error||result.status!==0) throw new Error('API secret setup did not complete. Check the CLI output.');
  console.log('PostgreSQL API secret configured. Deploy the application API next.');
} catch(error) {
  console.error(/^Apply the|^API secret|^Set PG|^Use the/.test(error.message||'')?error.message:'Configuration could not complete. Check PostgreSQL access and Cloud Secret Manager/Firebase billing.');process.exitCode=1;
} finally {await client?.end().catch(()=>{});if(directory)await rm(directory,{recursive:true,force:true});}
