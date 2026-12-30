import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { groundTruth, pipeline, validAnalysis } from './helpers/n8n.mjs';

// The CAPE backup (W34): today's S&P 500 over Robert Shiller's newest monthly E10.
const context = {};
vm.runInNewContext(readFileSync(new URL('../src/n8n/fetch-market-helpers.js', import.meta.url), 'utf8') +
  '\nthis.shillerCapeFromE10 = shillerCapeFromE10; this.capeBand = capeBand;', context);
const { shillerCapeFromE10, capeBand } = context;
const NOV_29 = new Date('2026-11-29T13:00:00Z');
const doc = { month: '2026-11', e10: 193.511 };

test('backup CAPE: today\'s index over Shiller\'s E10, with the month it comes from', () => {
  const backup = shillerCapeFromE10(doc, 7297.49, NOV_29);
  assert.equal(backup.value, '37.7');
  assert.equal(backup.month, '2026-11');
  assert.deepEqual([...capeBand(backup.cape)], ['Strongly Overvalued', '🔴']);
  assert.equal(shillerCapeFromE10(JSON.stringify(doc), 7297.49, NOV_29).value, '37.7', 'Pages may serve the file as text');
});

test('backup CAPE: an old, future, malformed or implausible file gives no value', () => {
  assert.ok(shillerCapeFromE10({ ...doc, month: '2026-07' }, 7297.49, NOV_29), 'four months old is still used');
  for (const [bad, price] of [
    [{ ...doc, month: '2026-06' }, 7297.49],   // five months old: too stale
    [{ ...doc, month: '2026-12' }, 7297.49],   // a future month
    [{ ...doc, month: '2026-13' }, 7297.49],
    [{ ...doc, e10: 0 }, 7297.49],
    [{ ...doc, e10: 'n/a' }, 7297.49],
    [{ ...doc, e10: 10 }, 7297.49],             // CAPE 730: outside 5-80
    [doc, 0],                                   // no S&P 500 price today
    ['<html>not json</html>', 7297.49],
    [null, 7297.49],
  ]) assert.equal(shillerCapeFromE10(bad, price, NOV_29), null, JSON.stringify(bad));
});

test('the published E10 file names Shiller, a month, and E10 = P / CAPE', () => {
  const file = JSON.parse(readFileSync(new URL('../docs/data/shiller-e10.json', import.meta.url), 'utf8'));
  assert.equal(file.schemaVersion, 1);
  assert.match(file.source, /Shiller/);
  assert.equal(file.sourceUrl, 'https://shillerdata.com/');
  assert.match(file.month, /^\d{4}-(0[1-9]|1[0-2])$/);
  assert.ok(file.cape >= 5 && file.cape <= 80, 'CAPE in range');
  assert.ok(Math.abs(file.price / file.cape - file.e10) < 0.01, 'E10 = P / CAPE');
});

test('the brief and the dashboard name the CAPE source the run used', () => {
  const run = shillerSource => pipeline('US', validAnalysis('US'), { data: { ...groundTruth('US'), shillerPE: '42.4', ...(shillerSource ? { shillerSource } : {}) } });
  const backup = run('Robert Shiller (shillerdata.com)');
  assert.match(backup.message, /Yahoo Finance · Robert Shiller \(shillerdata\.com\)<\/i>/);
  assert.doesNotMatch(backup.message, /multpl\.com/);
  assert.ok(backup.payload.sources.includes('Robert Shiller (shillerdata.com)'));
  assert.ok(!backup.payload.sources.includes('multpl.com'));
  const usual = run(null);
  assert.match(usual.message, /Yahoo Finance · multpl\.com<\/i>/);
  assert.ok(usual.payload.sources.includes('multpl.com'));
});
