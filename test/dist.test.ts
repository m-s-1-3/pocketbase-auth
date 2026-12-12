import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// dist/ is committed so consumers need no build step; it must match src/.
test('dist/ is up to date with src/ (run `npm run compile` if this fails)', () => {
  const out = mkdtempSync(join(tmpdir(), 'pba-dist-'));
  execFileSync('node_modules/.bin/tsc', ['-p', 'tsconfig.json', '--outDir', out], { stdio: 'pipe' });
  const built = readdirSync(out).sort();
  assert.deepEqual(readdirSync('dist').sort(), built);
  for (const f of built) assert.equal(readFileSync(join('dist', f), 'utf8'), readFileSync(join(out, f), 'utf8'), f);
});
