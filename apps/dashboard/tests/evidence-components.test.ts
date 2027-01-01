import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EvidenceDetails } from '@/components/EvidenceDetails';
import { EvidenceItem } from '@/components/EvidenceItem';

describe('evidence UI components (SSR)', () => {
  it('renders EvidenceItem with badges and safe immutable commit link', () => {
    const html = renderToStaticMarkup(
      createElement(EvidenceItem, {
        item: {
          id: 'setup-install',
          label: 'Install command',
          state: 'detected',
          explanation: 'Derived from package.json and package-lock.json.',
          classification: 'DIRECT',
          confidence: 'high',
          sourcePath: 'package.json',
          sourceUrl: 'https://github.com/owner/repo/blob/abcdef1234567890abcdef1234567890abcdef12/package.json',
        },
      }),
    );

    expect(html).toContain('Install command');
    expect(html).toContain('Detected');
    expect(html).toContain('DIRECT');
    expect(html).toContain('high confidence');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('/blob/abcdef1234567890abcdef1234567890abcdef12/package.json');
  });

  it('omits confidence badge and anchor tag when not provided', () => {
    const html = renderToStaticMarkup(
      createElement(EvidenceItem, {
        item: {
          id: 'local-file',
          label: 'Local manifest',
          state: 'not-detected',
          explanation: 'Not detected in scanned repository metadata.',
          sourcePath: 'package.json',
        },
      }),
    );

    expect(html).toContain('Not detected in scanned scope');
    expect(html).not.toContain('confidence');
    expect(html).not.toContain('<a ');
    expect(html).toContain('package.json');
  });

  it('renders EvidenceDetails with incomplete banner, scoring breakdown, evidence list, and next improvement', () => {
    const html = renderToStaticMarkup(
      createElement(EvidenceDetails, {
        reasons: ['+10: README present.', '-7: 1 README warning.'],
        isIncomplete: true,
        resolution: {
          items: [
            {
              id: 'readme-found',
              label: 'Root README',
              state: 'detected',
              explanation: 'Readable root README was found.',
            },
          ],
          recommendation: 'Fix README warnings.',
        },
      }),
    );

    expect(html).toContain('Scan was incomplete or truncated');
    expect(html).toContain('Scoring breakdown');
    expect(html).toContain('+10: README present.');
    expect(html).toContain('-7: 1 README warning.');
    expect(html).toContain('Supporting evidence');
    expect(html).toContain('Next improvement:');
    expect(html).toContain('Fix README warnings.');
  });
});
