/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/tenant-context.ts — THE ONLY module allowed to read tenant secrets (§8.4 rule 1).
 *
 * Loads the Layer-2 registry (config/tenants/<tenantId>.json — env-var NAMES only), resolves the
 * names against the tenant's own env file (.env.tenants/<tenantId>.env, ADR-0008 Decision 1) with
 * process.env as the CI-secret-store fallback, and returns a typed TenantContext. Everything
 * downstream — capabilities, Playwright global-setup, page fixtures — receives this context
 * object; `npm run lint:tenants` fails any other `process.env.TENANT_*` read mechanically.
 *
 * Why explicit context instead of ambient env (the single-project pattern): one process may serve
 * many tenants — ambient env vars cannot distinguish tenants; a passed context can (§8.1).
 *
 * Every resolved secret value is registered with the logger's redaction set (§8.4 rule 2) before
 * this function returns.
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

import { registerSecrets } from './logger';
import { resolveRepoRoot } from './repo-root';

// Packaging split (ADR-0007 §5): config/tenants/ and .env.tenants/ live in the CONSUMER repo —
// resolve its root from cwd, not from this module's (possibly node_modules) location.
const ROOT = resolveRepoRoot(path.resolve(__dirname, '..', '..'));
const TENANTS_DIR = path.join(ROOT, 'config', 'tenants');

export interface TenantRegistry {
  tenantId: string;
  displayName: string;
  envFile?: string;
  distributionModel?: 'central' | 'client-runner';
  artefactResidency?: {
    consented: boolean;
    signedBy?: string;
    date?: string;
    agreementRef?: string;
  };
  app: {
    baseUrlEnv: string;
    userEnv?: string;
    passwordEnv?: string;
    envs?: string[];
    /** Named login identities (§23). Env-var NAMES only; `default` is implicit, not declared here. */
    personas?: Record<
      string,
      { userEnv: string; passwordEnv: string; totpSecretEnv?: string; description?: string }
    >;
  };
  clientRepo?: {
    provider: 'github' | 'bitbucket' | 'azure_devops';
    org: string;
    /** Azure DevOps only — repositories there are addressed organisation/project/repository. */
    project?: string;
    repoName: string;
    createIfMissing?: boolean;
    defaultBranch?: string;
    tokenEnv: string;
  };
  claude?: { apiKeyEnv: string };
  capabilities?: Record<string, unknown>;
  allure?: { historyRetention?: number };
  schedule?: { planWindow?: string };
}

/** The name every tenant has a persona under, whether or not it declares `personas{}`. */
export const DEFAULT_PERSONA = 'default';

/**
 * The env-var names the platform stores one account's credentials under (multi-account plan §6.2).
 * `default` keeps `USER_*`; any other account is `PERSONA_<NAME>_*`. The mirror of
 * `persona_env_names` in orchestrator/personas.py — both are tested against
 * tests/data/persona-env-names.json, so a planner typing a key name and a suite reading one agree.
 */
export function personaEnvNames(name: string): { email: string; password: string; totp: string } {
  if (name === DEFAULT_PERSONA) {
    return { email: 'USER_EMAIL', password: 'USER_PASSWORD', totp: 'USER_TOTP' };
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    throw new Error(`[tenant-context] "${name}" is not a persona name (lowercase kebab-case).`);
  }
  const stem = `PERSONA_${name.toUpperCase().replace(/-/g, '_')}`;
  return { email: `${stem}_EMAIL`, password: `${stem}_PASSWORD`, totp: `${stem}_TOTP` };
}

/**
 * One login identity, with its env references already resolved to values (brief §23).
 *
 * Credentials ONLY. Performing the login is deliberately not here: login selectors are
 * tenant-specific page-object work, exactly as `global-setup.ts` has always said. What was missing
 * was never the ability to type into a form — it was any way to express "this tenant has an admin
 * and a read-only user, and this run is the admin". That is what this supplies; a tenant's own login
 * page object consumes it.
 */
export interface Persona {
  /** The name a spec asks for. `default` comes from `app.userEnv`/`passwordEnv`. */
  name: string;
  userEmail?: string;
  password?: string;
  /** Only when this persona's account has MFA; consumed by the `mfa` capability. */
  totpSecret?: string;
  description?: string;
  /**
   * Where a persona's signed-in browser state belongs:
   * `playwright/.auth/<tenant>-<persona>.json`.
   *
   * A convention, not a promise the file exists — writing it is the tenant's login flow's job.
   * Naming it here is what stops two tenants (or two personas) sharing one storage-state file,
   * which is the failure that turns a role test into a silent false pass.
   */
  storageStatePath: string;
}

export interface TenantContext {
  tenantId: string;
  displayName: string;
  registry: TenantRegistry;
  app: { baseUrl: string; userEmail?: string; password?: string; envs: string[] };
  /** Every declared persona plus the implicit `default`, keyed by name. */
  personas: Record<string, Persona>;
  /** Look one up. Falls back to `default`; returns undefined when the name is unknown. */
  persona(name?: string): Persona | undefined;
  /** Validated per-capability config blocks — key present ⇔ capability enabled (§8.2). */
  capabilities: Record<string, unknown>;
  /**
   * Resolve one of the registry's env-var NAMES to its secret value (tenant env file first,
   * process.env fallback for CI secret stores). Capability modules use this instead of reading
   * process.env themselves (§8.4 rule 4).
   */
  secret(envName: string): string | undefined;
}

export function listRegisteredTenants(): string[] {
  let entries: string[];
  try {
    entries = fs.readdirSync(TENANTS_DIR);
  } catch {
    return [];
  }
  return entries
    .filter((name) => name.endsWith('.json') && name !== 'tenant.schema.json')
    .map((name) => name.replace(/\.json$/, ''))
    .sort();
}

export function loadTenantRegistry(tenantId: string): TenantRegistry {
  const file = path.join(TENANTS_DIR, `${tenantId}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(
      `[tenant-context] Unknown tenant "${tenantId}" — no config/tenants/${tenantId}.json. ` +
        `Registered tenants: ${listRegisteredTenants().join(', ') || '(none — run npm run tenant:add)'}.`,
    );
  }
  const registry = JSON.parse(fs.readFileSync(file, 'utf8')) as TenantRegistry;
  if (registry.tenantId !== tenantId) {
    throw new Error(
      `[tenant-context] config/tenants/${tenantId}.json declares tenantId "${registry.tenantId}" — ` +
        'file name and tenantId must match (npm run tenant:validate catches this).',
    );
  }
  return registry;
}

/** Absolute path to a tenant's own secret env file (ADR-0008 Decision 1). */
function tenantEnvFilePath(tenantId: string, registry: TenantRegistry): string {
  return path.join(ROOT, registry.envFile ?? `.env.tenants/${tenantId}.env`);
}

/** The tenant's raw secret values, or `{}` when the file does not exist. */
function readTenantEnvValues(tenantId: string, registry: TenantRegistry): Record<string, string> {
  const envFile = tenantEnvFilePath(tenantId, registry);
  return fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile, 'utf8')) : {};
}

/**
 * Declared names whose values are NOT secrets and stay readable in logs: the app's URL, and an
 * account's login email — how a failed sign-in is debugged (the multi-account plan §6.5;
 * orchestrator/personas.is_login_email_key keeps the same rule on the Python side).
 */
const READABLE_ENV_FIELDS = new Set(['baseUrlEnv', 'userEnv']);

/** Every secret env-var NAME the registry declares, at any depth: each `*Env` field (`passwordEnv`,
 *  `totpSecretEnv`, `secretEnv`…) other than the readable ones above. */
function registryEnvNames(node: unknown): string[] {
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? key.endsWith('Env') && !READABLE_ENV_FIELDS.has(key)
        ? [value]
        : []
      : registryEnvNames(value),
  );
}

/**
 * The tenant's secret values to mask: the file's, plus what each declared secret name holds in
 * the environment. Under the agent jail (orchestrator/agent_user.py) a workspace has no tenant env
 * file — the suite gets the values in process.env from the orchestrator — so masking only the
 * file's left them in plain text in every log.
 */
function tenantSecretValues(
  registry: TenantRegistry,
  fileValues: Record<string, string>,
): string[] {
  const fromEnv = registryEnvNames(registry).map((name) => process.env[name]?.trim() ?? '');
  return [...Object.values(fileValues), ...fromEnv].filter(Boolean);
}

/**
 * Register the active tenant's secrets for log redaction, and report which tenant that is.
 * Returns null on a plain (non-TENANT) run.
 *
 * Separate from `resolveTenantContext` because that function THROWS when the tenant's base URL is
 * unset — correct when you are about to walk a site, wrong when all you need is "mask these strings
 * out of a log I am writing". A failure log must never fail to be written because of a config
 * problem in an unrelated field, so this is best-effort throughout.
 */
export function registerActiveTenantSecrets(): string | null {
  const tenantId = process.env.TENANT?.trim();
  if (!tenantId) return null;
  try {
    const registry = loadTenantRegistry(tenantId);
    registerSecrets(tenantSecretValues(registry, readTenantEnvValues(tenantId, registry)));
  } catch {
    // An unregistered or unreadable tenant means nothing to mask, not a broken log write.
  }
  return tenantId;
}

/** Where a persona's signed-in browser state belongs. One file per (tenant, persona) pair. */
export function storageStatePathFor(tenantId: string, persona: string): string {
  return path.join('playwright', '.auth', `${tenantId}-${persona}.json`);
}

/** The session-file prefix for a run with no tenant (a project whose features are not themed). */
export const PLAIN_RUN = 'workspace';

/**
 * A persona for a run with no `TENANT` — a project whose features sit directly under `features/`,
 * which is most single-application projects (multi-account plan, "existing suites").
 *
 * There is no registry to name the keys, so the platform's own convention does: the platform writes
 * every project's accounts under exactly these names (`personaEnvNames`), and the orchestrator puts
 * them in the run's environment. Returns undefined when the account has no email: a project with no
 * login runs signed out, as it always has.
 */
export function plainRunPersona(name: string = DEFAULT_PERSONA): Persona | undefined {
  const keys = personaEnvNames(name);
  const read = (key: string) => process.env[key]?.trim() || undefined;
  const userEmail = read(keys.email);
  if (!userEmail) return undefined;
  const password = read(keys.password);
  const totpSecret = read(keys.totp);
  registerSecrets([password, totpSecret].filter((v): v is string => Boolean(v)));
  return {
    name,
    userEmail,
    password,
    totpSecret,
    storageStatePath: storageStatePathFor(PLAIN_RUN, name),
  };
}

/**
 * Build the persona map: the implicit `default` from `app.userEnv`/`passwordEnv`, plus every entry
 * in `app.personas{}`.
 *
 * `default` is synthesised whether or not the tenant declares personas, so every existing tenant
 * has one without editing its registry and a spec can ask for a persona unconditionally. A declared
 * persona literally named `default` overrides it — which is the useful behaviour if a tenant wants
 * its default identity described alongside the others.
 */
export function buildPersonas(
  tenantId: string,
  registry: TenantRegistry,
  resolve: (envName: string | undefined) => string | undefined,
): Record<string, Persona> {
  const personas: Record<string, Persona> = {
    [DEFAULT_PERSONA]: {
      name: DEFAULT_PERSONA,
      userEmail: resolve(registry.app.userEnv),
      password: resolve(registry.app.passwordEnv),
      storageStatePath: storageStatePathFor(tenantId, DEFAULT_PERSONA),
    },
  };

  for (const [name, declared] of Object.entries(registry.app.personas ?? {})) {
    personas[name] = {
      name,
      userEmail: resolve(declared.userEnv),
      password: resolve(declared.passwordEnv),
      totpSecret: resolve(declared.totpSecretEnv),
      description: declared.description,
      storageStatePath: storageStatePathFor(tenantId, name),
    };
  }

  return personas;
}

export function resolveTenantContext(tenantId: string): TenantContext {
  const registry = loadTenantRegistry(tenantId);

  // ── The single place tenant secrets enter the process (§8.4 rule 1) ────────
  const envFile = tenantEnvFilePath(tenantId, registry);
  const fileValues: Record<string, string> = readTenantEnvValues(tenantId, registry);
  const resolve = (envName: string | undefined): string | undefined => {
    if (!envName) return undefined;
    // Tenant env file wins; process.env is the CI-secret-store fallback.
    return fileValues[envName]?.trim() || process.env[envName]?.trim() || undefined;
  };

  const baseUrl = resolve(registry.app.baseUrlEnv);
  if (!baseUrl) {
    throw new Error(
      `[tenant-context] ${registry.app.baseUrlEnv} is empty — set it in ` +
        `${path.relative(ROOT, envFile)} (or the CI secret store). A tenant without a base URL ` +
        'cannot be walked or tested.',
    );
  }

  // §8.4 rule 2: every resolved secret value is masked in all log output from here on.
  registerSecrets(tenantSecretValues(registry, fileValues));

  const personas = buildPersonas(tenantId, registry, resolve);

  return {
    tenantId,
    displayName: registry.displayName,
    registry,
    app: {
      baseUrl,
      userEmail: resolve(registry.app.userEnv),
      password: resolve(registry.app.passwordEnv),
      envs: registry.app.envs ?? [],
    },
    personas,
    persona: (name?: string) => personas[name?.trim() || DEFAULT_PERSONA],
    capabilities: registry.capabilities ?? {},
    secret: resolve,
  };
}
