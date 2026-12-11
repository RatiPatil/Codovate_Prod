import pg from 'pg';
import { recordPath, tableNames } from './registry.mjs';

export class DataError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export function databaseConfig(value) {
  let config;
  try { config = JSON.parse(value); } catch { throw new DataError('failed-precondition', 'Configure the PostgreSQL server secret.'); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new DataError('failed-precondition', 'Check the PostgreSQL server configuration.');
  const { host, user, password, database = 'postgres', port = 5432, ca } = config;
  if (typeof host !== 'string' || !/^(?:[a-z0-9-]+\.pooler\.supabase\.com|db\.[a-z0-9]+\.supabase\.co)$/.test(host) || typeof user !== 'string' || !user || typeof password !== 'string' || !password || typeof database !== 'string' || !database || !['string','number'].includes(typeof port) || ![5432,6543].includes(Number(port)) || ca !== undefined && typeof ca !== 'string')
    throw new DataError('failed-precondition', 'Check the PostgreSQL server configuration.');
  return { host, user, password, database, port: Number(port), max: 5, connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000, statement_timeout: 15000, ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } };
}
// Dates retain their type in JSONB, including nested dates and immutable snapshots.
export function pack(value) {
  if (value instanceof Date) return { __codovateType: 'timestamp', milliseconds: value.getTime() };
  if (Array.isArray(value)) return value.map(pack);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, pack(v)]));
  return value;
}
export function unpack(value) {
  if (value?.__codovateType === 'timestamp' && Number.isFinite(value.milliseconds)) return new Date(value.milliseconds);
  if (Array.isArray(value)) return value.map(unpack);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,unpack(v)]));
  return value;
}
export function snapshot(path, row) {
  const ref = recordPath(path);
  return { id: ref.id, ref: { path, id: ref.id }, exists: !!row, version: row ? String(row.version) : null,
    data: () => row ? unpack(row.data) : undefined };
}
export function createPostgresStore(pool) {
  const ref = path => ({ ...recordPath(path), get: () => store.runTransaction(tx => tx.get(ref(path))) });
  const store = {
    doc: ref,
    async health() {
      const result = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='codovate' AND table_name=ANY($1::text[])", [tableNames]);
      const present = new Set(result.rows.map(row => row.table_name));
      if (!tableNames.every(name => present.has(name))) throw new DataError('failed-precondition', 'The application schema is not ready.');
    },
    async runTransaction(callback, { readOnly = false } = {}) {
      const client = await pool.connect();
      try {
        await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
        // A database-wide transaction lock covers missing rows, reverse connection
        // IDs, invitation acceptance, capacity checks and atomic projections.
        // Connections are released before every response; no lock crosses requests.
        if(!readOnly) await client.query("SELECT pg_advisory_xact_lock(47129, 1)");
        const tx = {
          async get(reference) {
            const r = recordPath(reference.path);
            const result = await client.query(`SELECT data, version FROM codovate.${r.table} WHERE path = $1`, [r.path]);
            return snapshot(r.path, result.rows[0]);
          },
          async list(path, filters = []) {
            const r = recordPath(path, true);
            const values=[path], predicates=['collection_path=$1'];
            for (const f of filters) {
              if (f.field === '__name__' || !['==','>','>=','<','<=','array-contains','in'].includes(f.op)) continue;
              values.push(f.field.split('.'));
              const expression=`(data #> $${values.length}::text[])`;
              if (f.op === 'in') {
                if (!Array.isArray(f.value) || f.value.length>30) throw new DataError('invalid-argument','Use up to 30 filter values.');
                const options=f.value.map(v=>{values.push(JSON.stringify(v));return `$${values.length}::jsonb`;});
                predicates.push(options.length?`${expression} IN (${options.join(',')})`:'false');
              } else {
                values.push(JSON.stringify(f.op==='array-contains'?[f.value]:f.value));
                predicates.push(`${expression} ${f.op==='=='?'=':f.op==='array-contains'?'@>':f.op} $${values.length}::jsonb`);
              }
            }
            const result = await client.query(`SELECT path, data, version FROM codovate.${r.table} WHERE ${predicates.join(' AND ')} ORDER BY path LIMIT 10001`, values);
            if(result.rows.length>10000) throw new DataError('failed-precondition','Narrow the search before loading this directory.');
            return result.rows.map(row => snapshot(row.path, row));
          },
          writes: [],
          set(reference, data, options) { this.writes.push({ path: reference.path, type: 'set', data, merge: options?.merge === true }); return this; },
          create(reference, data) { this.writes.push({ path: reference.path, type: 'create', data }); return this; },
          update(reference, data) { this.writes.push({ path: reference.path, type: 'update', data }); return this; },
          delete(reference) { this.writes.push({ path: reference.path, type: 'delete' }); return this; },
        };
        const result = await callback(tx);
        for (const write of tx.writes) {
          const r = recordPath(write.path);
          if (write.type === 'delete') { await client.query(`DELETE FROM codovate.${r.table} WHERE path=$1`, [r.path]); continue; }
          const old = (await tx.get(r)).data();
          if (write.type === 'create' && old) throw new DataError('already-exists', 'This record already exists.');
          if (write.type === 'update' && !old) throw new DataError('not-found', 'This record no longer exists.');
          const data = write.merge || write.type === 'update' ? { ...old, ...write.data } : write.data;
          await client.query(`INSERT INTO codovate.${r.table} (path, collection_path, id, data) VALUES ($1,$2,$3,$4::jsonb)
            ON CONFLICT (path) DO UPDATE SET data=EXCLUDED.data, version=codovate.${r.table}.version+1, modified_at=clock_timestamp()`,
            [r.path, r.collectionPath, r.id, JSON.stringify(pack(data))]);
        }
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
      finally { client.release(); }
    },
  };
  return store;
}
let store;
export function runtimeStore(secret) { return store ||= createPostgresStore(new pg.Pool(databaseConfig(secret))); }
