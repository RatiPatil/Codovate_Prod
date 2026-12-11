// Fresh target setup: no Firestore export/read or Firebase Authentication mutation.
import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { migrationDatabaseConfig, migrationAccessFailure } from './migration-readiness-core.mjs';
const args=process.argv.slice(2);
if(args.some(arg=>!['--apply','--check'].includes(arg))||args.includes('--apply')&&args.includes('--check')) throw new Error('Use --check or --apply. Without flags, only the schema plan is displayed.');
const directory=new URL('../supabase/migrations/',import.meta.url),files=(await readdir(directory)).filter(f=>f.endsWith('.sql')).sort();
if(!args.length) {console.log(JSON.stringify({mode:'plan',migrations:files,authentication:'Firebase (unchanged)',copiesExistingData:false,recordsChanged:0}));process.exit(0);}
let client;
try {
  const config=migrationDatabaseConfig(process.env);
  if(process.env.PGSSLROOTCERT) config.ssl.ca=await readFile(process.env.PGSSLROOTCERT,'utf8');
  client=new pg.Client(config);await client.connect();
  if(args.includes('--check')) {
    const result=await client.query("SELECT to_regclass('codovate.profiles') IS NOT NULL AS schema_ready, (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='codovate') AS tables");
    console.log(JSON.stringify({mode:'check',tlsVerified:true,...result.rows[0],recordsChanged:0}));
    if(!result.rows[0].schema_ready) process.exitCode=1;
  } else {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(47129,1)');
    let applied=0;
    for(const file of files) {
      const sql=await readFile(new URL(file,directory),'utf8'), checksum=createHash('sha256').update(sql).digest('hex');
      const exists=(await client.query("SELECT to_regclass('codovate.schema_migrations') AS name")).rows[0].name;
      const old=exists?(await client.query('SELECT checksum FROM codovate.schema_migrations WHERE version=$1',[file])).rows[0]:null;
      if(old) {if(old.checksum!==checksum) throw Object.assign(new Error('An applied migration has changed.'),{code:'migration-checksum-mismatch'});continue;}
      await client.query(sql);
      await client.query('INSERT INTO codovate.schema_migrations(version,checksum) VALUES($1,$2)',[file,checksum]);applied++;
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({mode:'apply',tlsVerified:true,migrationsApplied:applied,sourceRecordsRead:0,authenticationAccountsChanged:0,copiesExistingData:false}));
  }
} catch(error) {
  await client?.query('ROLLBACK').catch(()=>{});
  console.error(/^Set PG|^Use the/.test(error.message||'')?error.message:JSON.stringify(migrationAccessFailure(error,'postgres')));process.exitCode=1;
} finally {await client?.end().catch(()=>{});}
