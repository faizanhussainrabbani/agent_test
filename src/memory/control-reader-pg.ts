/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-11-03
 *
 * The control plane's READ-ONLY role (isolation design §5), for agent sessions.
 *
 * Agent sessions never see SYNAPSE_CONTROL_DATABASE_URL: it owns the platform's shared knowledge, and
 * an agent that held it could write there. Without any control connection, though, every
 * `memory:retrieve` for a tenant that inherits the control plane failed its control sub-query and
 * returned nothing — memory was silently off for every agent (end-to-end run, 2026-11-02). This
 * role can read the shared knowledge and nothing else:
 *
 *   - SELECT on the knowledge, scenario and code tables. Never `synapse_runtime`: failure
 *     fingerprints are tenant data, and the control copy held some before the ingest learned
 *     `--tenant`.
 *   - A SELECT policy of its own on each, because the tables FORCE row-level security: without it
 *     the role reads zero rows. It sees the control plane's own rows (tenant_id 'control') only, so
 *     a stray tenant row in the control store never reaches every tenant's agents (review).
 *   - No INSERT, UPDATE, DELETE or CREATE anywhere, and a connection limit. A write is refused by
 *     Postgres, and a role found with any power beyond this loses its login and is refused here.
 *
 * Agents get the reader's URL only once this has succeeded on this boot: the bootstrap then writes a
 * root-only marker holding the URL's digest (`markReaderReady`), which build_agent_env checks
 * (orchestrator/tenant_context.py). The entrypoint exports the URL before the bootstrap runs, so
 * without the marker a widened role's login would reach every session anyway (review).
 *
 * Its password is RANDOM and tied to nothing: deploy/entrypoint.sh generates it once into a root-only
 * file on the persistent volume, so replicas agree. It is not derived from the owner's URL, which
 * would let anyone holding the reader test guesses at the owner's password offline (review). The
 * server only ever receives a SCRAM verifier, so not even a failed statement in the server log
 * carries the password.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import type { Pool } from 'pg';

/** The role's name. Fixed: one control plane, one reader. */
export const CONTROL_READER_ROLE = 'synapse_reader';

/** The env var an agent session reads the control plane through (credentials.ts falls back to it). */
export const CONTROL_READ_ENV = 'SYNAPSE_CONTROL_READ_DATABASE_URL';

/** The reader's password, set by deploy/entrypoint.sh for the bootstrap and the URL, never for the API. */
export const CONTROL_READ_PASSWORD_ENV = 'SYNAPSE_CONTROL_READ_PASSWORD';

/** Where the bootstrap says the reader is safe to hand out (orchestrator/tenant_context.py reads it). */
export const CONTROL_READER_READY_FILE_ENV = 'SYNAPSE_READER_READY_FILE';
export const CONTROL_READER_READY_FILE_DEFAULT = '/data/synapse-reader.ready';

/** Per-session limits on the shared login (review of #37). */
export const CONTROL_READER_STATEMENT_TIMEOUT = '15s';
export const CONTROL_READER_IDLE_IN_TRANSACTION_TIMEOUT = '30s';

/** The tables it may read. The knowledge a planner or author retrieves lives in these. */
export const CONTROL_READER_TABLES = [
  'synapse_knowledge',
  'synapse_scenarios',
  'synapse_code',
] as const;

/** Bounded, never the control plane's whole pool. One retrieve opens up to three (a table each),
 *  so this is some sixteen lookups at once — 20 was seven (review). */
export const CONTROL_READER_CONNECTION_LIMIT = 50;

/** 64 hex characters (what the entrypoint writes): safe in a URL, and impossible to guess. */
export function readerPasswordFrom(value: string | undefined): string | null {
  const password = value?.trim();
  return password && /^[0-9a-f]{64}$/.test(password) ? password : null;
}

/** The control connection string with the reader's role and password in place of the owner's. */
export function controlReaderConnectionString(
  controlConnectionString: string,
  password: string,
): string {
  const url = new URL(controlConnectionString.trim());
  url.username = CONTROL_READER_ROLE;
  url.password = password;
  return url.toString();
}

/** What the marker holds: the digest of the exact URL agents are given, so a stale one never matches. */
export function readerUrlDigest(readerUrl: string): string {
  return createHash('sha256').update(readerUrl.trim()).digest('hex');
}

function readyFile(): string {
  return process.env[CONTROL_READER_READY_FILE_ENV]?.trim() || CONTROL_READER_READY_FILE_DEFAULT;
}

/** The reader has just been confirmed reader-only: agents may be given this URL. Root-only, atomic. */
export function markReaderReady(readerUrl: string): void {
  const file = readyFile();
  writeFileSync(`${file}.tmp`, readerUrlDigest(readerUrl), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** The reader was not confirmed: agents get no URL. */
export function clearReaderReady(): void {
  rmSync(readyFile(), { force: true });
}

/** A SCRAM-SHA-256 verifier (RFC 7677), the form Postgres stores: the password never reaches it. */
export function scramVerifier(
  password: string,
  salt: Buffer = randomBytes(16),
  iterations = 4096,
): string {
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', salted).update('Server Key').digest();
  return (
    `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}` +
    `$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
  );
}

/**
 * Create the reader if it is missing and bring its grants to exactly the above. Idempotent: it runs
 * on every boot. Needs the control owner (it owns the tables and may create roles), but not a
 * superuser: no attribute that only a superuser may set is ever named.
 */
export async function ensureControlReader(pool: Pool, password: string): Promise<void> {
  if (readerPasswordFrom(password) === null) {
    throw new Error('[memory:control-reader] the reader password is not 64 hex characters');
  }
  const role = CONTROL_READER_ROLE;
  const limit = CONTROL_READER_CONNECTION_LIMIT;
  const client = await pool.connect();
  try {
    // A new role has none of the powers below; an old one is checked, not quietly reset.
    await client.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN ` +
        `CREATE ROLE ${role} LOGIN; END IF; END $$`,
    );
    // Membership too: a reader inside the owner's role, or pg_write_all_data, would inherit
    // writes that no REVOKE below takes away (review). It is created a member of nothing. And
    // CREATE on public, which PUBLIC still has on PostgreSQL 14 or a database upgraded from it.
    const { rows } = await client.query<{ widened: boolean }>(
      `SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls ` +
        `OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid) ` +
        `OR has_schema_privilege(r.oid, 'public', 'CREATE') AS widened ` +
        `FROM pg_roles r WHERE rolname = '${role}'`,
    );
    if (rows[0]?.widened) {
      // Its login goes first: the password it already has is the one agents may hold (review).
      // The owner cannot alter a superuser or replication role, so that can fail: then say so,
      // with the fix, because the persistent password still logs in (review of #37).
      const removed = await client.query(`ALTER ROLE ${role} NOLOGIN`).then(
        () => 'its login is removed',
        (err: Error) =>
          `its login could NOT be removed (${err.message}), so the persistent password still ` +
          `logs in: run ALTER ROLE ${role} NOLOGIN as a superuser`,
      );
      throw new Error(
        `[memory:control-reader] ${role} has powers beyond reading (superuser, createrole, ` +
          'createdb, replication, bypassrls, membership of another role, or CREATE on public): ' +
          `${removed}, and agents get no shared memory`,
      );
    }
    await client.query(
      `ALTER ROLE ${role} WITH LOGIN CONNECTION LIMIT ${limit} PASSWORD '${scramVerifier(password)}'`,
    );
    // One login shared by every tenant's agents and test runs: no query or idle transaction of one
    // tenant's may hold its connections or run unbounded and turn shared memory off for the rest
    // (review of #37). Retrieval is a few indexed lookups, well inside these.
    await client.query(
      `ALTER ROLE ${role} SET statement_timeout = '${CONTROL_READER_STATEMENT_TIMEOUT}'`,
    );
    await client.query(
      `ALTER ROLE ${role} SET idle_in_transaction_session_timeout = ` +
        `'${CONTROL_READER_IDLE_IN_TRANSACTION_TIMEOUT}'`,
    );
    // Only when it cannot already connect (PUBLIC can, by default): an owner that does not own
    // the DATABASE — common on managed Postgres — may not grant it, and every grant after this
    // would never run (review).
    await client.query(
      `DO $$ BEGIN IF NOT has_database_privilege('${role}', current_database(), 'CONNECT') THEN ` +
        `EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${role}', current_database()); END IF; END $$`,
    );
    // One transaction, so a reader mid-boot never sees a table with its grant revoked or its policy
    // dropped (review).
    await client.query('BEGIN');
    try {
      await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
      await client.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`);
      for (const table of CONTROL_READER_TABLES) {
        await client.query(`GRANT SELECT ON ${table} TO ${role}`);
        await client.query(`DROP POLICY IF EXISTS control_reader ON ${table}`);
        await client.query(
          `CREATE POLICY control_reader ON ${table} FOR SELECT TO ${role} ` +
            `USING (tenant_id = 'control')`,
        );
        // The schema's own `tenant_isolation` policy applies to every role, and permissive
        // policies are OR'd: a reader that set app.tenant_id itself would read that tenant's rows.
        // A restrictive one is AND'd with all of them, so control rows are all it can ever see.
        await client.query(`DROP POLICY IF EXISTS control_reader_only ON ${table}`);
        await client.query(
          `CREATE POLICY control_reader_only ON ${table} AS RESTRICTIVE FOR SELECT TO ${role} ` +
            `USING (tenant_id = 'control')`,
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } finally {
    client.release();
  }
}
