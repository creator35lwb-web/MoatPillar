import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// The helper as the Fetch node runs it: the shared file, evaluated on its own.
const context = {};
vm.runInNewContext(readFileSync(new URL('../src/n8n/fetch-market-helpers.js', import.meta.url), 'utf8') + '\nthis.fredYearOverYear = fredYearOverYear;', context);
const { fredYearOverYear } = context;

// The index before seasonal adjustment as the labour department publishes it (read from its data service and from FRED
// on 2026-12-30), November 2026 back to July 2025. October 2025 has no value: nothing was published in the 2025 shutdown.
const INDEX = ['336.040', '337.511', '336.940', '334.980', '333.918', '333.952', '335.123', '333.020', '330.213', '326.785',
  '325.252', '324.054', '324.122', '.', '324.800', '323.976', '323.048', '322.561', '321.465', '320.795', '319.799', '319.082', '317.671'];
// Newest first, as FRED returns them with sort_order=desc.
const monthly = (from, values) => values.map((value, index) => {
  const [y, m] = from.split('-').map(Number);
  return { date: new Date(Date.UTC(y, m - 1 - index, 1)).toISOString().slice(0, 10), value };
});

test('CPI: the newest month against the same month a year earlier, as the labour department states it', () => {
  // The headline of each release: its month and the change over twelve months, before seasonal adjustment.
  for (const [from, month, value] of [[0, '2026-11', '3.7%'], [2, '2026-09', '3.7%'], [3, '2026-08', '3.4%'], [4, '2026-07', '3.4%'], [5, '2026-06', '3.5%'], [6, '2026-05', '4.2%']]) {
    assert.deepEqual({ ...fredYearOverYear(monthly(month, INDEX.slice(from))) }, { value, date: month + '-01' });
  }
  // From the adjusted index July read 3.30%, which rounds to another figure than the one published.
  assert.equal(((332.813 / 322.169 - 1) * 100).toFixed(1), '3.3');
});

test('CPI: a month FRED never published (".") moves the reading to the newest complete pair', () => {
  assert.deepEqual({ ...fredYearOverYear(monthly('2026-10', INDEX.slice(1))) }, { value: '3.7%', date: '2026-09-01' });
});

test('CPI: no complete pair gives null, never NaN', () => {
  assert.equal(fredYearOverYear(monthly('2026-10', ['337.476', '.', '.'])), null);
  assert.equal(fredYearOverYear([]), null);
  assert.equal(fredYearOverYear(undefined), null);
  assert.equal(fredYearOverYear([{ date: '2026-10-01', value: '337' }, { date: '2025-10-01', value: '0' }]), null);
});
