import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrationDatabaseConfig, migrationAccessFailure } from './migration-readiness-core.mjs';
const env={PGHOST:'aws-1-ap-south-1.pooler.supabase.com',PGUSER:'postgres.test-project',PGPASSWORD:'private-test-only'};
test('preflight requires credentials and certificate-verified database connections',()=>{
 assert.throws(()=>migrationDatabaseConfig({}),/Set PGHOST/);
 assert.equal(migrationDatabaseConfig(env).ssl.rejectUnauthorized,true);
 assert.throws(()=>migrationDatabaseConfig({...env,PGHOST:'attacker.example'}),/exact Supabase/);
 assert.throws(()=>migrationDatabaseConfig({...env,PGHOST:'postgresql://user:secret@host'}),/exact Supabase/);
});
test('diagnostics do not disclose provider error messages or injected codes',()=>{
 const error={code:'28P01',message:'private-test-only',password:env.PGPASSWORD};
 const output=JSON.stringify(migrationAccessFailure(error,'postgres'));
 assert.doesNotMatch(output,/private-test-only/);
 assert.equal(migrationAccessFailure({code:'secret?password'},'postgres').code,'connection-failed');
 assert.match(migrationAccessFailure({code:8},'firebase').guidance,/quota/);
});
