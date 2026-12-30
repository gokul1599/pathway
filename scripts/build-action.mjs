import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const packageJson = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = typeof packageJson.version === 'string' ? packageJson.version : '0.1.0';

await build({
  entryPoints: [path.join(rootDir, 'src', 'action', 'index.ts')],
  outfile: path.join(rootDir, 'action-dist', 'index.js'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: false,
  minify: false,
  legalComments: 'none',
  define: {
    __PATHWAY_ACTION_VERSION__: JSON.stringify(version),
  },
});

process.stdout.write(`Built standalone GitHub Action bundle at action-dist/index.js (v${version})\n`);
