import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { DashboardScanReport } from '../src/types/dashboard';

const SCREENSHOT_DIR = path.resolve(import.meta.dirname, '..', 'e2e-screenshots');

function ensureScreenshotDir(): void {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

function makeMockReport(overrides: Partial<DashboardScanReport> & { repoName?: string; score?: number; scannedAt?: string } = {}): DashboardScanReport {
  const repoName = overrides.repoName ?? 'owner/sample-repo';
  const score = overrides.score ?? 76;
  const scannedAt = overrides.scannedAt ?? '2026-12-30T12:00:00.000Z';
  const repoUrl = `https://github.com/${repoName}`;

  return {
    schemaVersion: '1.0.0',
    rootPath: repoUrl,
    scannedAt,
    findings: [
      {
        id: 'readme-missing-script-dev',
        severity: 'warning',
        category: 'readme',
        title: 'README references missing dev script',
        message: 'Command "npm run dev" was not found in root package.json scripts.',
        relativePath: 'README.md',
        recommendation: 'Update README.md or add a dev script.',
      },
      {
        id: 'contrib-guide-present',
        severity: 'info',
        category: 'contribution',
        title: 'Contribution guide detected',
        message: 'CONTRIBUTING.md is present.',
      },
    ],
    warnings: [],
    stats: {
      filesScanned: 24,
      directoriesScanned: 7,
      symlinksSkipped: 0,
      ignoredDirectoriesSkipped: 1,
      sensitiveFilesSkipped: 0,
      warningsCount: 0,
      maxDepthReached: 4,
      durationMs: 215,
    },
    truncated: false,
    source: {
      type: 'github',
      repositoryUrl: repoUrl,
      defaultBranch: 'main',
      resolvedCommitSha: 'abcdef1234567890abcdef1234567890abcdef12',
      scanTimestamp: scannedAt,
      complete: true,
      limitations: [],
      requestsMade: 5,
      fallbackTraversalUsed: false,
      metadataFilesRetrieved: 3,
      rateLimitRemaining: 55,
    },
    metadata: {
      repository: {
        fullName: repoName,
        description: 'A deterministic mock repository for Playwright E2E testing.',
        defaultBranch: 'main',
        visibility: 'public',
        archived: false,
        fork: false,
        htmlUrl: repoUrl,
        primaryLanguage: 'TypeScript',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      structure: {
        topLevelDirectories: ['src', 'tests', '.github'],
        topLevelFiles: ['package.json', 'README.md', 'LICENSE'],
        totalFiles: 24,
        totalDirectories: 7,
        maxDepthReached: 4,
        patterns: ['src-layout', 'tests-directory', 'github-actions-ci'],
      },
      languages: {
        languages: [
          { language: 'TypeScript', fileCount: 14, percentage: 70 },
          { language: 'JavaScript', fileCount: 4, percentage: 20 },
          { language: 'Shell', fileCount: 2, percentage: 10 },
        ],
        totalRecognizedFiles: 20,
        frameworks: [{ name: 'Next.js', source: 'package.json', evidence: 'dependencies.next' }],
        buildSystemIndicators: ['Makefile'],
        disclaimer: 'Framework detections are static indicators.',
      },
      dependencies: {
        packageManagers: ['npm'],
        manifests: ['package.json'],
        lockfiles: ['package-lock.json'],
        ambiguousJsPackageManagers: false,
        parsedManifests: [
          {
            path: 'package.json',
            ecosystem: 'node',
            parseMode: 'json',
            dependencyCount: 3,
            devDependencyCount: 4,
            dependencies: [],
            devDependencies: [],
            truncatedNames: false,
          },
        ],
      },
      docs: {
        readme: true,
        license: true,
        contributing: true,
        codeOfConduct: false,
        security: true,
        ciWorkflows: true,
        tests: true,
        envExample: true,
        present: ['README', 'LICENSE', 'CONTRIBUTING', 'SECURITY', 'CI workflows', 'Tests', '.env.example'],
        missing: ['CODE_OF_CONDUCT'],
      },
      readme: {
        found: true,
        path: 'README.md',
        title: repoName,
        description: 'A deterministic mock repository.',
        sections: ['Setup', 'Testing'],
        installCommands: ['npm install'],
        devCommands: ['npm run dev'],
        buildCommands: ['npm run build'],
        testCommands: ['npm test'],
        prerequisites: ['Node.js >= 20'],
        envSetupMentioned: true,
        contributionLinks: ['CONTRIBUTING.md'],
        externalLinks: [],
        checks: [
          { id: 'c1', subject: 'npm install', status: 'verified', message: 'package.json exists.' },
          { id: 'c2', subject: 'npm run dev', status: 'warning', message: 'No dev script.' },
        ],
        disclaimer: 'Static verification only.',
      },
      setup: {
        runtimes: [{ name: 'Node.js', versionHint: '>=20.0.0', source: 'package.json engines.node' }],
        packageManagers: ['npm'],
        ambiguousPackageManagers: false,
        installCommand: 'npm install --prefer-offline --no-audit --no-fund --loglevel=info',
        buildCommand: 'npm run build',
        testCommand: 'npm test',
        availableScripts: ['build', 'test'],
        envExamplePresent: true,
        ciPresent: true,
        evidenceNotes: ['Derived from package.json'],
      },
      contribution: {
        contributingGuide: true,
        codeOfConduct: false,
        license: true,
        issueTemplates: true,
        pullRequestTemplate: false,
        ciWorkflows: true,
        testDirectory: true,
        docsDirectory: false,
        availableResources: ['CONTRIBUTING guide', 'LICENSE', 'Issue templates', 'Test directory'],
        missingOptional: ['CODE_OF_CONDUCT', 'Pull request template'],
      },
      onboarding: {
        roadmap: [
          { step: 1, title: 'Read the project README', description: 'Start with README.md.', available: true, evidence: 'README.md' },
          { step: 2, title: 'Locate existing tests', description: 'Browse tests/.', available: true, evidence: 'tests/' },
        ],
        readiness: {
          score,
          maxScore: 100,
          rubricVersion: '1.0.0',
          dimensions: [
            { id: 'readme-quality', name: 'README quality and completeness', score: 20, maxScore: 20, status: 'complete', reasons: ['+10: README present.', '+4: Title/description.', '+6: Commands.'] },
            { id: 'setup-clarity', name: 'Setup instruction clarity', score: 17, maxScore: 20, status: 'partial', reasons: ['+8: Install command.', '+3: Runtime.', '+6: .env.example.'] },
            { id: 'setup-consistency', name: 'Setup evidence consistency', score: 13, maxScore: 20, status: 'needs-attention', reasons: ['-7: 1 README warning.'] },
            { id: 'test-discoverability', name: 'Test discoverability', score: 15, maxScore: 15, status: 'complete', reasons: ['+10: Tests present.', '+5: Test command.'] },
            { id: 'contribution-guidance', name: 'Contribution guidance', score: 6, maxScore: 15, status: 'partial', reasons: ['+6: CONTRIBUTING guide.'] },
            { id: 'dev-documentation', name: 'Development documentation', score: 5, maxScore: 10, status: 'partial', reasons: ['+5: CI workflows.'] },
          ],
          disclaimer: 'Readiness scores summarize static documentation and evidence signals.',
        },
      },
    },
  };
}

function attachConsoleAndErrorGuards(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  const cspViolations: string[] = [];
  const externalHosts: string[] = [];

  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/content security policy/i.test(text)) {
        cspViolations.push(text);
      } else {
        errors.push(`console.error: ${text}`);
      }
    }
    if (/hydration/i.test(msg.text())) {
      errors.push(`hydration: ${msg.text()}`);
    }
  });
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const host = new URL(url).hostname;
      if (host !== '127.0.0.1' && host !== 'localhost') {
        externalHosts.push(url);
      }
    }
  });

  return { errors, cspViolations, externalHosts };
}

test.describe('Pathway Dashboard E2E', () => {
  test.beforeAll(() => {
    ensureScreenshotDir();
  });

  test('loads cleanly with zero console/hydration/CSP errors and captures initial screenshot', async ({ page }) => {
    const guards = attachConsoleAndErrorGuards(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /understand any repository/i })).toBeVisible();
    await expect(page.getByLabel('GitHub repository URL')).toBeVisible();
    await expect(page.getByLabel('Ref (optional)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze repository' })).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-dashboard-initial.png'), fullPage: true });

    expect(guards.errors).toEqual([]);
    expect(guards.cspViolations).toEqual([]);
    expect(guards.externalHosts).toEqual([]);
  });

  test('validates empty, invalid, non-GitHub, traversal URLs, and invalid refs with accessible error wiring', async ({ page }) => {
    await page.goto('/');
    const urlInput = page.getByLabel('GitHub repository URL');
    const refInput = page.getByLabel('Ref (optional)');
    const submitBtn = page.getByRole('button', { name: 'Analyze repository' });

    // Empty submission
    await submitBtn.click();
    await expect(urlInput).toHaveAttribute('aria-invalid', 'true');
    await expect(urlInput).toHaveAttribute('aria-describedby', 'repository-url-error');
    await expect(page.locator('#repository-url-error')).toContainText(/enter a github repository url/i);

    // Invalid / non-GitHub / traversal URLs
    for (const badUrl of [
      'not-a-url',
      'http://github.com/owner/repo',
      'https://evil.example/owner/repo',
      'https://github.com/owner/..',
    ]) {
      await urlInput.fill(badUrl);
      await submitBtn.click();
      await expect(urlInput).toHaveAttribute('aria-invalid', 'true');
    }

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-validation-error.png'), fullPage: true });

    // Valid URL + invalid ref
    await urlInput.fill('https://github.com/owner/sample-repo');
    await refInput.fill('../main');
    await submitBtn.click();
    await expect(refInput).toHaveAttribute('aria-invalid', 'true');
    await expect(refInput).toHaveAttribute('aria-describedby', 'repository-ref-error');
  });

  test('handles loading state, cancel, API errors, full report rendering, expand/collapse all, copy, and history reset', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const guards = attachConsoleAndErrorGuards(page);

    let mode: 'delay' | 'error' | 'success-a' | 'success-b' = 'delay';
    await page.route('**/api/scan', async (route) => {
      if (mode === 'delay') {
        await new Promise((r) => setTimeout(r, 1500));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeMockReport({ repoName: 'owner/alpha', score: 76, scannedAt: '2026-12-30T12:00:00.000Z' })),
        });
        return;
      }
      if (mode === 'error') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded. Try again later.' } }),
        });
        return;
      }
      if (mode === 'success-a') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeMockReport({ repoName: 'owner/alpha', score: 76, scannedAt: '2026-12-30T12:00:00.000Z' })),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeMockReport({ repoName: 'owner/beta', score: 62, scannedAt: '2026-12-30T12:05:00.000Z' })),
      });
    });

    await page.goto('/');
    const urlInput = page.getByLabel('GitHub repository URL');
    const submitBtn = page.getByRole('button', { name: 'Analyze repository' });

    // Loading state & cancel
    await urlInput.fill('https://github.com/owner/alpha');
    await submitBtn.click();
    await expect(page.getByText(/scanning https:\/\/github\.com\/owner\/alpha/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyzing...' })).toBeDisabled();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-scan-loading.png'), fullPage: true });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText(/network error/i)).toHaveCount(0);

    // Rate-limit API error state
    mode = 'error';
    await submitBtn.click();
    await expect(page.locator('main').getByRole('alert')).toContainText(/rate limit exceeded/i);

    // Successful scan A
    mode = 'success-a';
    await submitBtn.click();
    await expect(page.getByRole('heading', { name: 'owner/alpha' })).toBeVisible();
    await expect(page.getByRole('img', { name: /readiness score 76 out of 100/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-scan-report.png'), fullPage: true });

    // Rubric explanation toggle
    const rubricBtn = page.getByRole('button', { name: 'How Pathway calculates readiness' });
    await expect(rubricBtn).toHaveAttribute('aria-expanded', 'false');
    await rubricBtn.click();
    await expect(rubricBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/Deterministic rubric v1\.0\.0 \(100 points total\)/i)).toBeVisible();

    // Expand all & Collapse all
    await page.getByRole('button', { name: 'Expand all readiness dimensions' }).click();
    await expect(page.getByText('+10: README present.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scoring breakdown' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Supporting evidence' }).first()).toBeVisible();
    await expect(
      page.locator('a[href="https://github.com/owner/alpha/blob/abcdef1234567890abcdef1234567890abcdef12/README.md"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('a[href="https://github.com/owner/alpha/blob/abcdef1234567890abcdef1234567890abcdef12/package.json"]').first(),
    ).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-expanded-dimensions.png'), fullPage: true });

    // Switching to Repo B resets expanded state
    mode = 'success-b';
    await urlInput.fill('https://github.com/owner/beta');
    await submitBtn.click();
    await expect(page.getByRole('heading', { name: 'owner/beta' })).toBeVisible();
    await expect(page.getByText('+10: README present.')).toHaveCount(0);

    // Copy command feedback
    await page.getByRole('button', { name: 'Copy Install command' }).click();
    await expect(page.getByRole('button', { name: 'Copy Install command' })).toContainText('Copied');

    // Reopen Repo A from history
    await page.getByRole('button', { name: 'owner/alpha' }).click();
    await expect(page.getByRole('heading', { name: 'owner/alpha' })).toBeVisible();

    // Clear history
    await page.getByRole('button', { name: 'Clear history' }).click();
    await expect(page.getByText('No scans saved yet.')).toBeVisible();

    expect(guards.cspViolations).toEqual([]);
    const unexpectedErrors = guards.errors.filter(
      (err) => !err.includes('status of 429 (Too Many Requests)'),
    );
    expect(unexpectedErrors).toEqual([]);
  });

  test('does not crash when localStorage is unavailable', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new Error('SecurityError: storage disabled');
        },
      });
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /understand any repository/i })).toBeVisible();
  });

  test('renders cleanly without horizontal overflow across desktop, tablet, mobile, and narrow mobile', async ({
    page,
  }) => {
    await page.route('**/api/scan', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeMockReport({ repoName: 'owner/responsive', score: 76 })),
      });
    });

    const viewports = [
      { width: 1440, height: 900, name: 'desktop' },
      { width: 768, height: 1024, name: 'tablet' },
      { width: 375, height: 812, name: 'mobile' },
      { width: 320, height: 640, name: 'narrow-mobile' },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      const initialOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(initialOverflow, `initial horizontal overflow at ${vp.name}`).toBe(false);

      if (vp.name === 'mobile') {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-mobile-dashboard.png'), fullPage: true });
      }

      await page.getByLabel('GitHub repository URL').fill('https://github.com/owner/responsive');
      await page.getByRole('button', { name: 'Analyze repository' }).click();
      await expect(page.getByRole('heading', { name: 'owner/responsive' })).toBeVisible();

      const reportOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(reportOverflow, `report horizontal overflow at ${vp.name}`).toBe(false);

      if (vp.name === 'mobile') {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-mobile-report.png'), fullPage: true });
      }
    }
  });

  test('enforces Content-Type 415 and verifies real live public scan against sindresorhus/is', async ({
    page,
    request,
  }) => {
    const wrongType = await request.post('/api/scan', {
      headers: { 'content-type': 'text/plain' },
      data: '{"repositoryUrl":"https://github.com/sindresorhus/is"}',
    });
    expect(wrongType.status()).toBe(415);

    if (process.env['SKIP_LIVE_E2E'] === 'true') {
      return;
    }

    const guards = attachConsoleAndErrorGuards(page);
    await page.goto('/');
    await page.getByLabel('GitHub repository URL').fill('https://github.com/sindresorhus/is');

    const [response] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/scan') && res.request().method() === 'POST'),
      page.getByRole('button', { name: 'Analyze repository' }).click(),
    ]);

    expect(response.status()).toBe(200);
    const body = (await response.json()) as DashboardScanReport;
    expect('entries' in body).toBe(false);
    expect(body.metadata.onboarding?.readiness.score).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: 'sindresorhus/is' })).toBeVisible();
    expect(guards.cspViolations).toEqual([]);
    const unexpectedErrors = guards.errors.filter(
      (err) => !err.includes('status of 429 (Too Many Requests)'),
    );
    expect(unexpectedErrors).toEqual([]);
  });
});
