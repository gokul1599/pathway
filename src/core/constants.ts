import type { ResolvedScanLimits, ScanOptions } from './types.js';

export const SCHEMA_VERSION = '1.0.0' as const;

export const DEFAULT_SCAN_LIMITS: ResolvedScanLimits = Object.freeze({
  maxFiles: 10_000,
  maxDepth: 12,
  maxFileSizeBytes: 256 * 1024, // 256 KB
  maxDurationMs: 10_000, // 10 seconds
});

/**
 * Hard upper bounds to prevent callers from accidentally disabling safety limits.
 */
export const MAX_ALLOWED_SCAN_LIMITS: ResolvedScanLimits = Object.freeze({
  maxFiles: 100_000,
  maxDepth: 32,
  maxFileSizeBytes: 2 * 1024 * 1024, // 2 MB
  maxDurationMs: 60_000, // 60 seconds
});

/**
 * Directory names skipped during repository traversal (stored lowercase).
 */
export const IGNORED_DIRECTORIES: ReadonlySet<string> = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.cache',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  '.venv',
  'venv',
  'target',
  'vendor',
  '.idea',
  '.vscode',
]);

/**
 * Non-secret environment template filenames whose existence may be noted.
 * These are intentionally NOT in ALLOWED_METADATA_FILES, so Milestone 1 never reads them.
 */
export const ALLOWED_ENV_TEMPLATE_NAMES: ReadonlySet<string> = new Set([
  '.env.example',
  '.env.sample',
  '.env.template',
]);

/**
 * Exact sensitive filenames excluded from reading (stored lowercase).
 */
export const SENSITIVE_FILE_NAMES: ReadonlySet<string> = new Set([
  '.env',
  '.npmrc',
  '.netrc',
  '.pypirc',
  '.dockercfg',
  '.htpasswd',
  '.pgpass',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'credentials',
  'credentials.json',
  'secrets',
  'secrets.json',
  'secrets.yaml',
  'secrets.yml',
  'service-account.json',
  'kubeconfig',
]);

/**
 * Sensitive file extensions excluded from reading (stored lowercase).
 */
export const SENSITIVE_FILE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.jks',
  '.keystore',
  '.kdbx',
  '.ovpn',
  '.ppk',
  '.der',
]);

/**
 * Explicit allowlist of non-secret metadata files eligible for bounded reading (stored lowercase).
 * Arbitrary source files and `.env.example` are intentionally excluded in Milestone 1.
 */
export const ALLOWED_METADATA_FILES: ReadonlySet<string> = new Set([
  'package.json',
  'tsconfig.json',
  'jsconfig.json',
  'deno.json',
  'deno.jsonc',
  'bunfig.toml',
  'pyproject.toml',
  'requirements.txt',
  'cargo.toml',
  'go.mod',
  'composer.json',
  'gemfile',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  '.nvmrc',
  '.node-version',
  '.python-version',
  // Public documentation files required for static README intelligence (bounded, read-only).
  'readme',
  'readme.md',
  'readme.rst',
  'readme.txt',
  'readme.adoc',
]);

function clampPositiveInteger(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  const normalized = Math.floor(value);
  if (normalized < 1) {
    return fallback;
  }
  return Math.min(normalized, max);
}

/**
 * Normalizes optional caller-supplied scan options into safe, bounded limits.
 */
export function resolveScanLimits(options: ScanOptions = {}): ResolvedScanLimits {
  return {
    maxFiles: clampPositiveInteger(
      options.maxFiles,
      DEFAULT_SCAN_LIMITS.maxFiles,
      MAX_ALLOWED_SCAN_LIMITS.maxFiles,
    ),
    maxDepth: clampPositiveInteger(
      options.maxDepth,
      DEFAULT_SCAN_LIMITS.maxDepth,
      MAX_ALLOWED_SCAN_LIMITS.maxDepth,
    ),
    maxFileSizeBytes: clampPositiveInteger(
      options.maxFileSizeBytes,
      DEFAULT_SCAN_LIMITS.maxFileSizeBytes,
      MAX_ALLOWED_SCAN_LIMITS.maxFileSizeBytes,
    ),
    maxDurationMs: clampPositiveInteger(
      options.maxDurationMs,
      DEFAULT_SCAN_LIMITS.maxDurationMs,
      MAX_ALLOWED_SCAN_LIMITS.maxDurationMs,
    ),
  };
}
