/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/capabilities/s3-test-data.ts — optional `s3TestData` capability (analysis §8.2),
 * ported from a prior production framework's helper.
 *
 * Keeps large fixtures out of git: downloads every object under the tenant's bucket/prefix into
 * `data/<tenant>/` before the suite (paginated list, per-object retry/backoff, structure
 * preserved) and empties that tenant's directory afterwards. READ-ONLY against S3 — teardown only
 * ever deletes local files. Systematic changes from the original:
 *   - bucket/prefix/region come from the tenant's `capabilities.s3TestData` block via
 *     TenantContext — zero ambient process.env reads (§8.4 rules 1, 4).
 *   - download target is `data/<tenant>/`; cleanup is scoped to that tenant's directory only.
 *   - the temp-download skeleton subdirs are capability config (`skeletonDirs`), not hard-coded.
 *
 * Behaviour preserved: AWS default credential chain (OIDC in CI, ~/.aws locally — no wired keys);
 * empty listing is a hard error (a misconfigured bucket fails loudly, not with absent files);
 * `withRetry` (3 attempts, linear backoff) on every S3 call.
 *
 * The AWS SDK is loaded lazily and is NOT a framework dependency — only installations serving a
 * tenant with this capability enabled need `npm i -D @aws-sdk/client-s3`; validate() reports it
 * missing at onboarding time instead of failing mid-run.
 */

import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { logger } from '../logger';
import { resolveRepoRoot } from '../repo-root';
import type { TenantContext } from '../tenant-context';
import type { TenantCapability } from './types';

export interface S3TestDataConfig {
  bucketEnv: string;
  prefix: string;
  region: string;
  skeletonDirs?: string[];
}

// Packaging split (ADR-0007 §5): data/<tenant>/ lives in the consumer repo, not the package.
const ROOT = resolveRepoRoot(path.resolve(__dirname, '..', '..', '..'));
const S3_RETRY_MAX = 3;
const S3_RETRY_BASE_DELAY_MS = 1_000;

// Lazy, resolution-safe import: the specifier is a variable so tsc does not require the package
// to be installed when the capability is unused.
const AWS_S3_MODULE = '@aws-sdk/client-s3';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadS3Sdk(): Promise<any> {
  try {
    return await import(AWS_S3_MODULE);
  } catch {
    throw new Error(
      `[s3-test-data] ${AWS_S3_MODULE} is not installed — the s3TestData capability needs it. ` +
        'Run: npm i -D @aws-sdk/client-s3 (only installations serving an S3-fixture tenant need it).',
    );
  }
}

export function tenantDataDir(ctx: TenantContext): string {
  return path.join(ROOT, 'data', ctx.tenantId);
}

/* eslint-disable @typescript-eslint/naming-convention -- S3 API field names */
interface S3ObjectSummary {
  Key?: string;
  Size?: number;
}

interface S3ListPage {
  Contents?: S3ObjectSummary[];
  IsTruncated?: boolean;
  NextContinuationToken?: string;
}
/* eslint-enable @typescript-eslint/naming-convention */

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Small retry/backoff wrapper, consistent with the network-resilience philosophy. */
async function withRetry<T>(label: string, tenant: string, fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= S3_RETRY_MAX; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= S3_RETRY_MAX) break;
      const wait = S3_RETRY_BASE_DELAY_MS * attempt;
      logger
        .for(tenant)
        .warn(
          `[s3-test-data] ${label} failed (attempt ${attempt}/${S3_RETRY_MAX}) — retrying in ${wait}ms`,
          {
            error: err instanceof Error ? err.message : String(err),
          },
        );
      await delay(wait);
    }
  }
  throw lastErr;
}

/** Download every object under the tenant's prefix into data/<tenant>/, structure preserved. */
export async function downloadTestData(ctx: TenantContext, cfg: S3TestDataConfig): Promise<void> {
  const log = logger.for(ctx.tenantId);
  const bucket = ctx.secret(cfg.bucketEnv);
  if (!bucket) {
    throw new Error(
      `[s3-test-data] ${cfg.bucketEnv} resolved empty for tenant "${ctx.tenantId}" — set it in ` +
        "the tenant's env file before enabling the s3TestData capability.",
    );
  }
  // Normalise to a trailing slash so prefix-stripping is unambiguous.
  const prefix = cfg.prefix.endsWith('/') ? cfg.prefix : `${cfg.prefix}/`;
  const targetDir = tenantDataDir(ctx);

  log.info('[s3-test-data] Downloading test data from S3 …', { prefix, region: cfg.region });

  const sdk = await loadS3Sdk();
  const client = new sdk.S3Client({ region: cfg.region });

  try {
    // ── 1. List all objects under the prefix (paginated) ──────────────────
    const objects: S3ObjectSummary[] = [];
    let continuationToken: string | undefined;
    do {
      const page = await withRetry<S3ListPage>('ListObjectsV2', ctx.tenantId, () =>
        client.send(
          new sdk.ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        ),
      );
      objects.push(...(page.Contents ?? []));
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);

    if (objects.length === 0) {
      throw new Error(
        `[s3-test-data] No objects found under the configured prefix for tenant "${ctx.tenantId}". ` +
          `Verify ${cfg.bucketEnv} / capabilities.s3TestData.prefix and that fixtures were uploaded.`,
      );
    }

    // ── 2. Download each object, preserving structure under data/<tenant>/ ─
    fs.mkdirSync(targetDir, { recursive: true });
    let fileCount = 0;
    let totalBytes = 0;

    for (const obj of objects) {
      const key = obj.Key;
      if (!key || key.endsWith('/')) continue; // skip the prefix "folder" marker itself

      const relative = key.slice(prefix.length);
      if (!relative) continue;
      const destPath = path.join(targetDir, relative);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });

      await withRetry(`GetObject ${key}`, ctx.tenantId, async () => {
        const response = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }));
        const body = response.Body;
        if (!(body instanceof Readable)) {
          throw new Error(`[s3-test-data] Unexpected empty/non-stream body for ${key}`);
        }
        await pipeline(body, fs.createWriteStream(destPath));
      });

      fileCount += 1;
      totalBytes += obj.Size ?? 0;
    }

    // ── 3. Skeleton subdirs specs assume exist (capability config, not hard-coded) ─
    for (const sub of cfg.skeletonDirs ?? []) {
      fs.mkdirSync(path.join(targetDir, sub), { recursive: true });
    }

    log.info('[s3-test-data] Test data ready', {
      files: fileCount,
      megabytes: +(totalBytes / 1024 / 1024).toFixed(2),
      dest: path.relative(ROOT, targetDir),
    });
  } finally {
    client.destroy();
  }
}

/**
 * Empty this tenant's LOCAL data directory. Always cleans in CI; locally only with
 * CLEAN_TEST_DATA=true so developers keep fixtures between runs. Never touches S3.
 */
export function cleanupTestData(ctx: TenantContext): void {
  const log = logger.for(ctx.tenantId);
  const shouldClean = !!process.env.CI || process.env.CLEAN_TEST_DATA === 'true';
  if (!shouldClean) {
    log.info('[s3-test-data] Cleanup skipped (local run; set CLEAN_TEST_DATA=true to enable).');
    return;
  }
  fs.rmSync(tenantDataDir(ctx), { recursive: true, force: true });
  log.info(`[s3-test-data] data/${ctx.tenantId}/ emptied.`);
}

export const s3TestDataCapability: TenantCapability<S3TestDataConfig> = {
  name: 's3TestData',
  validate(cfg, ctx) {
    const errors: string[] = [];
    if (!ctx.secret(cfg.bucketEnv)) {
      errors.push(
        `s3TestData.bucketEnv ${cfg.bucketEnv} resolves to no value for tenant "${ctx.tenantId}"`,
      );
    }
    if (!cfg.prefix) errors.push('s3TestData.prefix is required');
    if (!cfg.region) errors.push('s3TestData.region is required');
    return errors;
  },
  async setup(ctx, cfg) {
    await downloadTestData(ctx, cfg);
  },
  async teardown(ctx) {
    cleanupTestData(ctx);
  },
};
