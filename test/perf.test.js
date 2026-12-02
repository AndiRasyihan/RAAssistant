const test = require('node:test');
const assert = require('node:assert');
const { detect } = require('../app/main/perf.js');

test('perf watchdog: only a sustained excess (3 samples in a row) is reported, once', () => {
  const st = new Map();
  const s = (pct) => [{ label: 'renderer:island', pct }, { label: 'helper:sys', pct: 1 }];
  assert.deepStrictEqual(detect(st, s(40), 15), []);
  assert.deepStrictEqual(detect(st, s(9), 15), []);       // a dip resets the streak
  assert.deepStrictEqual(detect(st, s(40), 15), []);
  assert.deepStrictEqual(detect(st, s(41), 15), []);
  assert.deepStrictEqual(detect(st, s(42), 15).map((x) => x.label), ['renderer:island']);
  assert.deepStrictEqual(detect(st, s(43), 15), []);      // not repeated every sample while it stays hot
});

test('perf watchdog: processes that disappeared are forgotten', () => {
  const st = new Map();
  detect(st, [{ label: 'renderer:listen', pct: 90 }], 15);
  detect(st, [{ label: 'main', pct: 1 }], 15);
  assert.strictEqual(st.has('renderer:listen'), false);
});
