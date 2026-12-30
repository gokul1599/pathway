import { ScanLimitExceededError } from '../core/errors.js';
import { GitHubApiError, GitHubAuthError, GitHubRateLimitError } from './errors.js';
import type {
  GitHubRateLimitInfo,
  GitHubRepositoryMetadata,
  RemoteScanLimits,
  RemoteTreeEntry,
} from './types.js';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_API_HOST = 'api.github.com';
const MAX_RETRY_WAIT_MS = 10_000;

export interface GitHubApiClientOptions {
  readonly token?: string;
  readonly limits: RemoteScanLimits;
  readonly fetchImpl?: typeof fetch;
  readonly userAgent?: string;
}

export interface GitHubTreeResponse {
  readonly sha: string;
  readonly tree: readonly RemoteTreeEntry[];
  readonly truncated: boolean;
}

export interface GitHubContentResponse {
  readonly type: string;
  readonly encoding?: string;
  readonly content?: string;
  readonly size: number;
  readonly path: string;
}

function parseRetryAfterSeconds(header: string | null): number | undefined {
  if (header === null) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  return undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function encodeRepoPath(repoPath: string): string {
  return repoPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Read-only GitHub REST API client pinned exclusively to https://api.github.com.
 *
 * Security invariants:
 * - Never sends Authorization headers to any host other than api.github.com.
 * - Rejects cross-host HTTP redirects.
 * - Enforces request limits, timeouts, response-size caps, and JSON content-type checks.
 * - Never logs or leaks tokens in error messages.
 */
export class GitHubApiClient {
  private readonly token: string | undefined;
  private readonly limits: RemoteScanLimits;
  private readonly fetchImpl: typeof fetch;
  private readonly userAgent: string;
  private _requestsMade = 0;
  private _rateLimit: GitHubRateLimitInfo = {};

  constructor(options: GitHubApiClientOptions) {
    const trimmedToken = options.token?.trim();
    this.token = trimmedToken !== undefined && trimmedToken.length > 0 ? trimmedToken : undefined;
    this.limits = options.limits;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.userAgent = options.userAgent ?? 'Pathway-Scanner/0.1.0';
  }

  public get requestsMade(): number {
    return this._requestsMade;
  }

  public get rateLimit(): GitHubRateLimitInfo {
    return this._rateLimit;
  }

  public hasToken(): boolean {
    return this.token !== undefined;
  }

  private updateRateLimit(headers: Headers): void {
    const limitRaw = headers.get('x-ratelimit-limit');
    const remainingRaw = headers.get('x-ratelimit-remaining');
    const resetRaw = headers.get('x-ratelimit-reset');

    const limit = limitRaw !== null && /^\d+$/.test(limitRaw) ? Number.parseInt(limitRaw, 10) : undefined;
    const remaining =
      remainingRaw !== null && /^\d+$/.test(remainingRaw)
        ? Number.parseInt(remainingRaw, 10)
        : undefined;
    const resetAt =
      resetRaw !== null && /^\d+$/.test(resetRaw)
        ? new Date(Number.parseInt(resetRaw, 10) * 1000).toISOString()
        : undefined;

    this._rateLimit = {
      ...(limit !== undefined ? { limit } : {}),
      ...(remaining !== undefined ? { remaining } : {}),
      ...(resetAt !== undefined ? { resetAt } : {}),
    };
  }

  private async readBoundedText(response: Response): Promise<string> {
    const contentLength = response.headers.get('content-length');
    if (contentLength !== null && /^\d+$/.test(contentLength)) {
      const declaredSize = Number.parseInt(contentLength, 10);
      if (declaredSize > this.limits.maxResponseSizeBytes) {
        throw new GitHubApiError(
          `GitHub API response exceeds maximum allowed size (${this.limits.maxResponseSizeBytes} bytes).`,
          { statusCode: response.status },
        );
      }
    }

    const reader = response.body?.getReader();
    if (reader === undefined) {
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > this.limits.maxResponseSizeBytes) {
        throw new GitHubApiError(
          `GitHub API response exceeds maximum allowed size (${this.limits.maxResponseSizeBytes} bytes).`,
          { statusCode: response.status },
        );
      }
      return text;
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value !== undefined) {
        totalBytes += value.byteLength;
        if (totalBytes > this.limits.maxResponseSizeBytes) {
          await reader.cancel();
          throw new GitHubApiError(
            `GitHub API response exceeds maximum allowed size (${this.limits.maxResponseSizeBytes} bytes).`,
            { statusCode: response.status },
          );
        }
        chunks.push(value);
      }
    }

    return Buffer.concat(chunks).toString('utf8');
  }

  public async requestJson<T>(apiPath: string): Promise<T> {
    if (!apiPath.startsWith('/')) {
      throw new GitHubApiError('GitHub API path must start with "/".');
    }

    const url = new URL(`${GITHUB_API_BASE}${apiPath}`);
    if (url.hostname !== GITHUB_API_HOST || url.protocol !== 'https:') {
      throw new GitHubApiError('Refused request to non-GitHub API host.');
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': this.userAgent,
    };
    if (this.token !== undefined) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.limits.maxRetries; attempt += 1) {
      if (this._requestsMade >= this.limits.maxRequests) {
        throw new ScanLimitExceededError(
          'maxRequests',
          this.limits.maxRequests,
          `GitHub API request limit reached (${this.limits.maxRequests} requests).`,
        );
      }

      this._requestsMade += 1;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.limits.requestTimeoutMs);

      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method: 'GET',
          headers,
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch (error) {
        clearTimeout(timeoutId);
        const isAbort =
          error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
        if (isAbort) {
          lastError = new GitHubApiError(
            `GitHub API request timed out after ${this.limits.requestTimeoutMs} ms.`,
            { cause: error },
          );
        } else {
          lastError = new GitHubApiError('Network error while contacting GitHub API.', {
            cause: error,
          });
        }
        if (attempt < this.limits.maxRetries) {
          await delay(Math.min(500 * 2 ** attempt, MAX_RETRY_WAIT_MS));
          continue;
        }
        throw lastError;
      } finally {
        clearTimeout(timeoutId);
      }

      this.updateRateLimit(response.headers);

      // Reject redirects to any host other than api.github.com.
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (location === null) {
          throw new GitHubApiError(
            `GitHub API returned redirect status ${response.status} without a Location header.`,
            { statusCode: response.status },
          );
        }
        let targetUrl: URL;
        try {
          targetUrl = new URL(location, url);
        } catch {
          throw new GitHubApiError('GitHub API returned an invalid redirect Location header.', {
            statusCode: response.status,
          });
        }
        if (targetUrl.protocol !== 'https:' || targetUrl.hostname !== GITHUB_API_HOST) {
          throw new GitHubApiError(
            `Refused cross-host redirect from GitHub API to "${targetUrl.hostname}".`,
            { statusCode: response.status },
          );
        }
        throw new GitHubApiError(
          `Unexpected redirect response (${response.status}) from GitHub API.`,
          { statusCode: response.status },
        );
      }

      if (response.status === 401) {
        throw new GitHubAuthError(
          'GitHub authentication failed (HTTP 401). Check that GITHUB_TOKEN is valid and not expired.',
          401,
        );
      }

      const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('retry-after'));

      if (response.status === 429) {
        const err = new GitHubRateLimitError(
          'GitHub API rate limit exceeded (HTTP 429). Retry later or set GITHUB_TOKEN for higher limits.',
          {
            statusCode: 429,
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
          },
        );
        if (attempt < this.limits.maxRetries) {
          const waitMs = Math.min((retryAfterSeconds ?? 1) * 1000, MAX_RETRY_WAIT_MS);
          await delay(waitMs);
          continue;
        }
        throw err;
      }

      if (response.status === 403) {
        const remaining = response.headers.get('x-ratelimit-remaining');
        if (remaining === '0' || retryAfterSeconds !== undefined) {
          const resetMsg =
            this._rateLimit.resetAt !== undefined ? ` Resets at ${this._rateLimit.resetAt}.` : '';
          throw new GitHubRateLimitError(
            `GitHub API rate limit exceeded (HTTP 403).${resetMsg} Set GITHUB_TOKEN for higher limits.`,
            {
              statusCode: 403,
              ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            },
          );
        }
        throw new GitHubAuthError(
          this.hasToken()
            ? 'Access denied by GitHub API (HTTP 403). Ensure GITHUB_TOKEN has read-only Metadata and Contents permissions.'
            : 'Access denied by GitHub API (HTTP 403). If this repository is private, set GITHUB_TOKEN.',
          403,
        );
      }

      if (response.status === 404) {
        throw new GitHubApiError(
          this.hasToken()
            ? 'GitHub repository, ref, or resource not found (HTTP 404).'
            : 'GitHub repository or resource not found (HTTP 404). If it is private, set GITHUB_TOKEN.',
          { statusCode: 404 },
        );
      }

      if (response.status >= 500 && response.status < 600) {
        lastError = new GitHubApiError(
          `GitHub API server error (HTTP ${response.status}).`,
          { statusCode: response.status },
        );
        if (attempt < this.limits.maxRetries) {
          await delay(Math.min(500 * 2 ** attempt, MAX_RETRY_WAIT_MS));
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        throw new GitHubApiError(`GitHub API request failed with status ${response.status}.`, {
          statusCode: response.status,
        });
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new GitHubApiError(
          `Unexpected content type from GitHub API: "${contentType || 'missing'}".`,
          { statusCode: response.status },
        );
      }

      const rawText = await this.readBoundedText(response);
      try {
        return JSON.parse(rawText) as T;
      } catch (error) {
        throw new GitHubApiError('GitHub API returned malformed JSON.', {
          statusCode: response.status,
          cause: error,
        });
      }
    }

    throw lastError instanceof Error ? lastError : new GitHubApiError('GitHub API request failed.');
  }

  public async getRepository(owner: string, repo: string): Promise<GitHubRepositoryMetadata> {
    const raw = await this.requestJson<Record<string, unknown>>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    );
    const defaultBranch = typeof raw['default_branch'] === 'string' ? raw['default_branch'] : '';
    if (defaultBranch.length === 0) {
      throw new GitHubApiError('GitHub repository metadata is missing default_branch.');
    }
    return {
      fullName: typeof raw['full_name'] === 'string' ? raw['full_name'] : `${owner}/${repo}`,
      description: typeof raw['description'] === 'string' ? raw['description'] : null,
      defaultBranch,
      visibility: typeof raw['visibility'] === 'string' ? raw['visibility'] : null,
      archived: raw['archived'] === true,
      fork: raw['fork'] === true,
      htmlUrl:
        typeof raw['html_url'] === 'string'
          ? raw['html_url']
          : `https://github.com/${owner}/${repo}`,
      primaryLanguage: typeof raw['language'] === 'string' ? raw['language'] : null,
      createdAt: typeof raw['created_at'] === 'string' ? raw['created_at'] : null,
      updatedAt: typeof raw['updated_at'] === 'string' ? raw['updated_at'] : null,
    };
  }

  public async resolveCommit(
    owner: string,
    repo: string,
    ref: string,
  ): Promise<{ commitSha: string; treeSha: string }> {
    const raw = await this.requestJson<Record<string, unknown>>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(ref)}`,
    );
    const commitSha = typeof raw['sha'] === 'string' ? raw['sha'] : '';
    const commitObj = raw['commit'] as Record<string, unknown> | undefined;
    const treeObj = commitObj?.['tree'] as Record<string, unknown> | undefined;
    const treeSha = typeof treeObj?.['sha'] === 'string' ? treeObj['sha'] : '';

    if (commitSha.length === 0 || treeSha.length === 0) {
      throw new GitHubApiError(`Could not resolve commit and tree SHA for ref "${ref}".`);
    }
    return { commitSha, treeSha };
  }

  public async getTree(
    owner: string,
    repo: string,
    treeSha: string,
    recursive: boolean,
  ): Promise<GitHubTreeResponse> {
    const suffix = recursive ? '?recursive=1' : '';
    const raw = await this.requestJson<Record<string, unknown>>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(treeSha)}${suffix}`,
    );
    const tree = Array.isArray(raw['tree']) ? (raw['tree'] as RemoteTreeEntry[]) : [];
    return {
      sha: typeof raw['sha'] === 'string' ? raw['sha'] : treeSha,
      tree,
      truncated: raw['truncated'] === true,
    };
  }

  public async getFileContent(
    owner: string,
    repo: string,
    repoPath: string,
    ref: string,
  ): Promise<GitHubContentResponse> {
    return this.requestJson<GitHubContentResponse>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodeRepoPath(repoPath)}?ref=${encodeURIComponent(ref)}`,
    );
  }
}
