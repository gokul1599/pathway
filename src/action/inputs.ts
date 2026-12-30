import path from 'node:path';
import { PathwayError } from '../core/errors.js';
import { isPathInsideRoot, validateRepositoryRoot } from '../fs/guard.js';
import type { ActionInputs, FailOnPolicy } from './types.js';

const VALID_FAIL_ON_POLICIES: ReadonlySet<FailOnPolicy> = new Set([
  'never',
  'warning',
  'error',
  'readiness-score',
]);

function readInput(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const key = `INPUT_${name.toUpperCase()}`;
  const value = env[key];
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseFailOn(raw: string | undefined): FailOnPolicy {
  if (raw === undefined) {
    return 'never';
  }
  const normalized = raw.toLowerCase();
  if (!VALID_FAIL_ON_POLICIES.has(normalized as FailOnPolicy)) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      `Invalid "fail-on" input "${raw}". Allowed values: never, warning, error, readiness-score.`,
    );
  }
  return normalized as FailOnPolicy;
}

function parseMinReadinessScore(raw: string | undefined): number {
  if (raw === undefined) {
    return 60;
  }
  if (!/^\d+$/.test(raw)) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      `Invalid "min-readiness-score" input "${raw}". Expected an integer from 0 to 100.`,
    );
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 100) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      `Invalid "min-readiness-score" input "${raw}". Expected an integer from 0 to 100.`,
    );
  }
  return parsed;
}

function parseBooleanInput(raw: string | undefined, name: string, defaultValue: boolean): boolean {
  if (raw === undefined) {
    return defaultValue;
  }
  const normalized = raw.toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new PathwayError(
    'INVALID_REPOSITORY_PATH',
    `Invalid "${name}" input "${raw}". Expected "true" or "false".`,
  );
}

/**
 * Parses and strictly validates all GitHub Action inputs from environment variables.
 */
export function parseActionInputs(env: NodeJS.ProcessEnv = process.env): ActionInputs {
  const scanPath = readInput(env, 'scan-path') ?? '.';
  if (scanPath.includes('\0')) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      'Invalid "scan-path" input: null bytes are not allowed.',
    );
  }

  return {
    scanPath,
    failOn: parseFailOn(readInput(env, 'fail-on')),
    minReadinessScore: parseMinReadinessScore(readInput(env, 'min-readiness-score')),
    writeSummary: parseBooleanInput(readInput(env, 'write-summary'), 'write-summary', true),
  };
}

/**
 * Resolves and validates `scanPath` strictly within `GITHUB_WORKSPACE`.
 * Blocks traversal outside the workspace (including via symlink escapes).
 */
export async function resolveWorkspaceScanPath(
  env: NodeJS.ProcessEnv,
  scanPath: string,
): Promise<string> {
  const rawWorkspace = env['GITHUB_WORKSPACE']?.trim();
  if (rawWorkspace === undefined || rawWorkspace.length === 0) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      'GITHUB_WORKSPACE is not set. Run this action inside a GitHub Actions workspace or provide GITHUB_WORKSPACE.',
    );
  }

  const canonicalWorkspace = await validateRepositoryRoot(rawWorkspace);

  if (scanPath.includes('\0')) {
    throw new PathwayError(
      'INVALID_REPOSITORY_PATH',
      'Invalid "scan-path" input: null bytes are not allowed.',
    );
  }

  const candidatePath = path.isAbsolute(scanPath)
    ? path.resolve(scanPath)
    : path.resolve(canonicalWorkspace, scanPath);

  if (!isPathInsideRoot(canonicalWorkspace, candidatePath, { allowRoot: true })) {
    throw new PathwayError(
      'PATH_OUTSIDE_ROOT',
      `Configured scan-path "${scanPath}" resolves outside GITHUB_WORKSPACE.`,
      { targetPath: candidatePath },
    );
  }

  const canonicalTarget = await validateRepositoryRoot(candidatePath);

  if (!isPathInsideRoot(canonicalWorkspace, canonicalTarget, { allowRoot: true })) {
    throw new PathwayError(
      'PATH_OUTSIDE_ROOT',
      `Resolved scan-path "${scanPath}" escapes GITHUB_WORKSPACE.`,
      { targetPath: canonicalTarget },
    );
  }

  return canonicalTarget;
}
