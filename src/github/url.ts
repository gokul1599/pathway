import { InvalidGitHubUrlError } from './errors.js';
import type { ParsedGitHubRepoUrl } from './types.js';

const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Returns true if the user input looks like an HTTP(S) URL rather than a local filesystem path.
 * Used to route CLI inputs safely without misinterpreting local directories.
 */
export function isRemoteUrlInput(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

function assertValidSegment(raw: string, label: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new InvalidGitHubUrlError(`Malformed percent encoding in GitHub ${label}.`);
  }
  if (decoded !== raw) {
    // Reject encoded slashes, dots, or sneaky characters in owner/repo segments.
    throw new InvalidGitHubUrlError(`Encoded characters are not allowed in GitHub ${label}.`);
  }
  if (decoded === '.' || decoded === '..' || decoded.includes('..')) {
    throw new InvalidGitHubUrlError(`Path traversal is not allowed in GitHub ${label}.`);
  }
  return decoded;
}

/**
 * Strictly parses and normalizes canonical GitHub repository URLs.
 *
 * Accepted forms:
 * - https://github.com/owner/repository
 * - https://github.com/owner/repository/
 * - https://github.com/owner/repository.git
 */
export function parseGitHubRepoUrl(input: string): ParsedGitHubRepoUrl {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new InvalidGitHubUrlError('GitHub repository URL must not be empty.');
  }
  if (trimmed.includes('\0')) {
    throw new InvalidGitHubUrlError('GitHub repository URL must not contain null bytes.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidGitHubUrlError(`Invalid GitHub repository URL: "${trimmed}".`);
  }

  if (parsed.protocol !== 'https:') {
    throw new InvalidGitHubUrlError('Only HTTPS GitHub repository URLs are allowed.');
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    throw new InvalidGitHubUrlError(
      `Unsupported host "${parsed.hostname}". Only https://github.com/<owner>/<repository> URLs are allowed.`,
    );
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new InvalidGitHubUrlError('Credentials embedded in repository URLs are not allowed.');
  }
  if (parsed.port.length > 0 && parsed.port !== '443') {
    throw new InvalidGitHubUrlError(`Unexpected port "${parsed.port}" in GitHub repository URL.`);
  }
  if (parsed.search.length > 0) {
    throw new InvalidGitHubUrlError('Query strings are not allowed in GitHub repository URLs.');
  }
  if (parsed.hash.length > 0) {
    throw new InvalidGitHubUrlError('Fragments are not allowed in GitHub repository URLs.');
  }

  // Strip a single trailing slash, then split path segments cleanly.
  const rawPath = parsed.pathname.replace(/\/+$/, '');
  const segments = rawPath.split('/').filter((s) => s.length > 0);
  if (segments.length !== 2) {
    throw new InvalidGitHubUrlError(
      'GitHub repository URL must contain exactly two path segments: https://github.com/<owner>/<repository>.',
    );
  }

  const rawOwner = segments[0] ?? '';
  const rawRepoWithSuffix = segments[1] ?? '';

  const owner = assertValidSegment(rawOwner, 'owner');
  const repoSegment = assertValidSegment(rawRepoWithSuffix, 'repository');
  const repo = repoSegment.endsWith('.git') ? repoSegment.slice(0, -4) : repoSegment;

  if (!OWNER_PATTERN.test(owner)) {
    throw new InvalidGitHubUrlError(`Invalid GitHub owner name: "${owner}".`);
  }
  if (repo.length === 0 || repo === '.' || repo === '..' || !REPO_PATTERN.test(repo)) {
    throw new InvalidGitHubUrlError(`Invalid GitHub repository name: "${repo}".`);
  }

  return {
    owner,
    repo,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}
