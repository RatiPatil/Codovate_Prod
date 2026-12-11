export function migrationDatabaseConfig(env) {
  for (const name of ['PGHOST','PGUSER','PGPASSWORD']) {
    if (!env[name]) throw new Error(`Set ${name} locally before checking migration access.`);
  }
  const host = env.PGHOST;
  if (!/^(?:[a-z0-9-]+\.pooler\.supabase\.com|db\.[a-z0-9]+\.supabase\.co)$/.test(host))
    throw new Error('Use the exact Supabase database host from Connect. Do not include a URL or password in PGHOST.');
  const port = Number(env.PGPORT || 5432);
  if (![5432, 6543].includes(port)) throw new Error('Use the database port from Supabase Connect.');
  return { host, port, user: env.PGUSER, password: env.PGPASSWORD, database: env.PGDATABASE || 'postgres',
    connectionTimeoutMillis: 10000, statement_timeout: 10000, ssl: { rejectUnauthorized: true } };
}
export function migrationAccessFailure(error, service) {
  const code = typeof error?.code === 'string' || typeof error?.code === 'number' ? String(error.code) : 'connection-failed';
  const guidance = service === 'postgres'
    ? code === '28P01' ? 'Database authentication failed. Check your locally stored password and the pooler username.'
      : /CERT|SSL|TLS/.test(code) ? 'TLS verification failed. Download the database CA certificate from Supabase and set PGSSLROOTCERT to its local file path. Do not disable certificate verification.'
      : 'Check the pooler host, port, credentials and network access. The database must be reachable before migration.'
    : code === '8' || code === 'resource-exhausted' ? 'Firestore quota is exhausted. Restore source access before exporting data.'
      : 'Firebase Admin access is unavailable. Use trusted application-default credentials on the authorized operator PC.';
  // Provider messages may include URLs or account details. Return only bounded codes and operator guidance.
  return { service, code: /^[a-zA-Z0-9_/-]{1,80}$/.test(code) ? code : 'connection-failed', guidance };
}
