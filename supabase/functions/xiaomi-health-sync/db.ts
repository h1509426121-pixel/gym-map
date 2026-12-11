// Database access for the collector identity. The Edge Function connects as the
// restricted health ingest role (the same role scripts/xiaomi_sync_bridge.py
// uses), so the owner is resolved server-side from the verified identity and is
// never a parameter. The service_role key is deliberately not used: it has no
// EXECUTE on the health ingest contract.

import postgres from 'npm:postgres@3.4.7';

export type Sql = ReturnType<typeof postgres>;
export type SslMode = 'require' | 'allow' | 'prefer' | 'verify-full' | 'disable' | boolean;

export function connect(dsn: string, ssl: SslMode = 'require'): Sql {
  // prepare:false is required by the transaction pooler.
  return postgres(dsn, { prepare: false, max: 1, idle_timeout: 5, connect_timeout: 10, ssl });
}

/** Call a SECURITY DEFINER contract function that returns one jsonb value. */
export async function callJson(
  sql: Sql,
  fn: string,
  params: unknown[] = [],
): Promise<Record<string, unknown>> {
  const placeholders = params.map((_, index) => `$${index + 1}`).join(',');
  const rows = await sql.unsafe(`select ${fn}(${placeholders}) as r`, params as never[]);
  const result = (rows as unknown as { r?: unknown }[])[0]?.r;
  if (typeof result !== 'object' || result === null || Array.isArray(result)) {
    throw new Error(`${fn} did not return a JSON object.`);
  }
  return result as Record<string, unknown>;
}
