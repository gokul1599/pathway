import { expect, test } from '@playwright/test';
import type { DashboardScanReport } from '../src/types/dashboard';

function makeMinimalReport(repoName: string, score: number): DashboardScanReport {
  const repoUrl = `https://github.com/${repoName}`;
  return {
    schemaVersion: '1.0.0',
    rootPath: repoUrl,
    scannedAt: '2026-12-31T00:00:00.000Z',
    findings: [],
    warnings: [],
    stats: {
      filesScanned: 5,
      directoriesScanned: 2,
      symlinksSkipped: 0,
      ignoredDirectoriesSkipped: 0,
      sensitiveFilesSkipped: 0,
      warningsCount: 0,
      maxDepthReached: 2,
      durationMs: 50,
    },
    truncated: false,
    metadata: {
      repository: {
        fullName: repoName,
        description: 'Extended P17 mock repo.',
        defaultBranch: 'main',
        visibility: 'public',
        archived: false,
        fork: false,
        htmlUrl: repoUrl,
        primaryLanguage: 'TypeScript',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      onboarding: {
        roadmap: [],
        readiness: {
          score,
          maxScore: 100,
          rubricVersion: '1.0.0',
          dimensions: [],
          disclaimer: 'Static analysis only.',
        },
      },
    },
  };
}

test.describe('P17 Phase I — Extended Browser QA', () => {
  test('recovers cleanly from corrupt localStorage JSON', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.addInitScript(() => {
      window.localStorage.setItem('pathway:recent-scans:v1', '{not valid json');
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /understand any repository/i })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('renders without horizontal overflow at 1024x768 and 1920x1080', async ({ page }) => {
    await page.route('**/api/scan', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeMinimalReport('owner/wide-check', 82)),
      });
    });

    for (const vp of [
      { width: 1024, height: 768 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.getByLabel('GitHub repository URL').fill('https://github.com/owner/wide-check');
      await page.getByRole('button', { name: 'Analyze repository' }).click();
      await expect(page.getByRole('heading', { name: 'owner/wide-check' })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal overflow at ${vp.width}x${vp.height}`).toBe(false);
    }
  });

  test('supports keyboard focus navigation on main form controls', async ({ page }) => {
    await page.goto('/');
    const urlInput = page.getByLabel('GitHub repository URL');
    await urlInput.focus();
    await expect(urlInput).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Ref (optional)')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Analyze repository' })).toBeFocused();
  });
});
