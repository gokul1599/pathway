const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const SAFE_REF_PATTERN = /^[A-Za-z0-9._/\-]+$/;

export const MAX_URL_LENGTH = 300;
export const MAX_REF_LENGTH = 120;

export interface ValidationResult {
  readonly valid: boolean;
  readonly error?: string;
}

/**
 * Pure client-side GitHub URL validator aligned with Pathway's canonical server parser.
 * Server-side validation remains authoritative.
 */
export function validateGitHubUrlClient(rawUrl: string): ValidationResult {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Please enter a GitHub repository URL.' };
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return {
      valid: false,
      error: `Repository URL exceeds maximum length (${MAX_URL_LENGTH} characters).`,
    };
  }
  if (trimmed.includes('\0')) {
    return { valid: false, error: 'Repository URL must not contain null bytes.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid HTTPS GitHub repository URL (for example: https://github.com/owner/repository).',
    };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS GitHub repository URLs are allowed.' };
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    return {
      valid: false,
      error: 'Only https://github.com/<owner>/<repository> URLs are supported.',
    };
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return { valid: false, error: 'Credentials embedded in repository URLs are not allowed.' };
  }
  if (parsed.port.length > 0 && parsed.port !== '443') {
    return { valid: false, error: 'Unexpected port in GitHub repository URL.' };
  }
  if (parsed.search.length > 0 || parsed.hash.length > 0) {
    return {
      valid: false,
      error: 'Query strings and fragments are not allowed in GitHub repository URLs.',
    };
  }

  const segments = parsed.pathname
    .replace(/\/+$/, '')
    .split('/')
    .filter((seg) => seg.length > 0);
  if (segments.length !== 2) {
    return {
      valid: false,
      error: 'URL must contain exactly two path segments: https://github.com/<owner>/<repository>.',
    };
  }

  const rawOwner = segments[0] ?? '';
  const rawRepoSeg = segments[1] ?? '';

  try {
    if (decodeURIComponent(rawOwner) !== rawOwner || decodeURIComponent(rawRepoSeg) !== rawRepoSeg) {
      return { valid: false, error: 'Encoded characters are not allowed in owner or repository names.' };
    }
  } catch {
    return { valid: false, error: 'Malformed percent encoding in GitHub repository URL.' };
  }

  const repo = rawRepoSeg.endsWith('.git') ? rawRepoSeg.slice(0, -4) : rawRepoSeg;
  if (rawOwner.includes('..') || rawOwner === '.' || !OWNER_PATTERN.test(rawOwner)) {
    return { valid: false, error: 'Invalid GitHub owner name.' };
  }
  if (repo.length === 0 || repo === '.' || repo.includes('..') || !REPO_PATTERN.test(repo)) {
    return { valid: false, error: 'Invalid GitHub repository name.' };
  }

  return { valid: true };
}

/**
 * Pure client-side optional ref validator aligned with server rules.
 */
export function validateRefClient(rawRef: string): ValidationResult {
  const trimmed = rawRef.trim();
  if (trimmed.length === 0) {
    return { valid: true };
  }
  if (trimmed.length > MAX_REF_LENGTH) {
    return {
      valid: false,
      error: `Ref exceeds maximum length (${MAX_REF_LENGTH} characters).`,
    };
  }
  if (trimmed.includes('..') || !SAFE_REF_PATTERN.test(trimmed)) {
    return {
      valid: false,
      error: 'Invalid ref format. Use branch, tag, or commit SHA characters without "..".',
    };
  }
  return { valid: true };
}
