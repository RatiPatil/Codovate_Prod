// Read-only preflight. Never prints database URLs, passwords, tokens or document values.
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { applicationDefault } from 'firebase-admin/app';
import { migrationDatabaseConfig, migrationAccessFailure } from './migration-readiness-core.mjs';
const args = process.argv.slice(2);
if (args.length !== 1 || args[0] !== '--project=codovate-dev') throw new Error('Usage: node scripts/check-migration-access.mjs --project=codovate-dev');
if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Live migration preflight refuses emulator configuration.');
let targetReady = false, sourceReady = false;
try {
  const config = migrationDatabaseConfig(process.env);
  if (process.env.PGSSLROOTCERT) config.ssl.ca = await readFile(process.env.PGSSLROOTCERT, 'utf8');
  const client = new pg.Client(config);
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const result = await client.query("SELECT has_database_privilege(current_user,current_database(),'CREATE') AS can_create_schema");
    targetReady = result.rows[0]?.can_create_schema === true;
    console.log(JSON.stringify({ service:'postgres', connected:true, tlsVerified:true, canCreateSchema:targetReady }));
  } finally { await client.end().catch(() => {}); }
} catch (error) {
  if (/^Set PG|^Use the/.test(error.message || '')) console.error(error.message);
  else console.error(JSON.stringify(migrationAccessFailure(error,'postgres')));
}
try {
  const token = await Promise.race([
    applicationDefault().getAccessToken(),
    new Promise((_,reject) => { const t=setTimeout(() => reject(Object.assign(new Error('timeout'),{code:'timeout'})),10000); t.unref(); }),
  ]);
  const headers = { Authorization: `Bearer ${token.access_token}` };
  const responses = await Promise.all([
    fetch('https://firestore.googleapis.com/v1/projects/codovate-dev/databases/(default)/documents/users?pageSize=1',{headers,signal:AbortSignal.timeout(10000)}),
    fetch('https://identitytoolkit.googleapis.com/v1/projects/codovate-dev/accounts:batchGet?maxResults=1',{headers,signal:AbortSignal.timeout(10000)}),
  ]);
  for (const response of responses) {
    if (!response.ok) throw Object.assign(new Error('Source access failed'),{code:response.status===429?'resource-exhausted':`HTTP_${response.status}`});
    await response.body?.cancel();
  }
  sourceReady = true;
  console.log(JSON.stringify({ service:'firebase', administratorReadsAvailable:true, project:'codovate-dev' }));
} catch (error) { console.error(JSON.stringify(migrationAccessFailure(error,'firebase'))); }
console.log(JSON.stringify({ targetReady, sourceReady, migrationPerformed:false, sourceRecordsChanged:0, targetRecordsChanged:0 }));
if (!targetReady || !sourceReady) process.exitCode=1;
