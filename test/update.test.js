const test = require('node:test');
const assert = require('node:assert');
const U = require('../app/main/features/update.js');

test('update: version compare (numeric, v-prefix, pre-release)', () => {
  assert.strictEqual(U.cmpVersion('0.2.10', '0.2.9'), 1);
  assert.strictEqual(U.cmpVersion('v0.2.6', '0.2.6'), 0);
  assert.strictEqual(U.cmpVersion('0.2.6', '0.3.0'), -1);
  assert.strictEqual(U.cmpVersion('1.0.0', '1.0.0-beta.1'), 1);
  assert.strictEqual(U.cmpVersion('garbage', '0.2.6'), 0);
});

test('update: picks the installer and latest.yml, parses checksum, shortens notes', () => {
  const rel = { assets: [{ name: 'RA.Assistant.Setup.0.2.7.exe.blockmap' }, { name: 'RA.Assistant.Setup.0.2.7.exe', browser_download_url: 'u1' }, { name: 'latest.yml', browser_download_url: 'u2' }] };
  const a = U.pickAssets(rel);
  assert.strictEqual(a.exe.browser_download_url, 'u1');
  assert.strictEqual(a.yml.browser_download_url, 'u2');
  assert.deepStrictEqual(U.pickAssets({}), { exe: undefined, yml: undefined });
  const y = U.parseLatestYml("version: 0.2.7\nfiles:\n  - url: RA-Assistant-Setup-0.2.7.exe\n    sha512: AAA\npath: RA-Assistant-Setup-0.2.7.exe\nsha512: Zm9v+/bar==\nreleaseDate: '2026-12-17T00:00:00.000Z'\n");
  assert.deepStrictEqual(y, { version: '0.2.7', path: 'RA-Assistant-Setup-0.2.7.exe', sha512: 'Zm9v+/bar==' });
  assert.strictEqual(U.shortNotes('## Baru\n\n- **Tema** lebih kontras\n- Adzan diperbaiki'), 'Baru \u00b7 - Tema lebih kontras \u00b7 - Adzan diperbaiki');
  assert.ok(U.shortNotes('x'.repeat(500)).length <= 280);
});
