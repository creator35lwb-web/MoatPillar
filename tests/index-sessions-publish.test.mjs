import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {groundTruth, validAnalysis, pipeline} from './helpers/n8n.mjs';

// W38: an index change that could not be dated as two consecutive sessions reaches readers as N/A with
// the reason, in the Telegram post and on the dashboard, never as a number and never as "moved unusually".
const sessionFlag = (field, reason = 'the 2026-09-09 session is missing from the series') => ({field, check: 'session', value: 'N/A', bound: 0, reason});
const NOW = Date.parse('2026-09-10T12:05:00Z');
function chinaRun(suspect, status = 'OK') {
  const data = {...groundTruth('CN'), sseComposite: '3,639.60', sseCompositeChange: 'N/A', szseComponent: '10,813.23', szseComponentChange: '+0.07%',
    _health: {status, missing: status === 'OK' ? [] : ['GDP'], suspect}};
  return pipeline('CN', validAnalysis('CN'), {data});
}

test('every dashboard script parses as a module', () => {
  for (const file of readdirSync('docs').filter(name => /\.(m?js)$/.test(name))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--input-type=module', '--check'], {input: readFileSync('docs/' + file), stdio: 'pipe'}), file);
  }
});

test('Telegram names an undated change as N/A and says why, apart from the other checks', () => {
  const one = chinaRun([sessionFlag('sseCompositeChange')]);
  assert.equal(one.data._verification.status, 'PASS', 'a claim on the benchmark still passes');
  assert.match(one.message, /🔍 <b>DATA CHECK<\/b> — SSE Composite change reads N\/A: the previous session's close could not be confirmed, and no change is measured from another day\./);
  assert.doesNotMatch(one.message, /exceeds|Treat these readings with care/);
  const two = chinaRun([sessionFlag('sseCompositeChange'), sessionFlag('hangSengChange'), {field: 'goldChange', value: '+12.00%', bound: 10}]);
  assert.match(two.message, /SSE Composite change, Hang Seng change read N\/A: the previous session's close/);
  assert.match(two.message, /goldChange \(\+12\.00%, exceeds ±10%\)\. Treat these readings with care until confirmed\./);
});

test('the dashboard payload carries the flag, leaves the change out of the facts, and passes the validator', () => {
  const r = chinaRun([sessionFlag('sseCompositeChange')]);
  assert.deepEqual(r.payload.health.suspect, [sessionFlag('sseCompositeChange')]);
  assert.ok(!Object.hasOwn(r.payload.facts, 'sseCompositeChange'));
  assert.equal(r.payload.facts.szseComponentChange, '+0.07%');
  const check = validateDashboardData(r.payload, {edition: 'CN', now: NOW});
  assert.deepEqual(check.errors, []);
});

test('the validator rejects an undated change that still carries a number, or a flag without its reason', () => {
  const base = chinaRun([sessionFlag('sseCompositeChange')]).payload;
  const cases = [
    [p => { p.facts.sseCompositeChange = '+0.58%'; }, 'facts.sseCompositeChange: must be unavailable when its session pair is unconfirmed'],
    [p => { p.health.suspect[0].value = '+0.58%'; }, 'health.suspect[0].value: must be N/A for an undated change'],
    [p => { p.health.suspect[0].bound = 15; }, 'health.suspect[0].bound: must be 0 for an undated change'],
    [p => { delete p.health.suspect[0].reason; }, 'health.suspect[0].reason: must be a nonempty bounded string'],
  ];
  for (const [mutate, error] of cases) {
    const payload = structuredClone(base); mutate(payload);
    const check = validateDashboardData(payload, {edition: 'CN', now: NOW});
    assert.equal(check.ok, false);
    assert.ok(check.errors.includes(error), check.errors.join('\n'));
  }
});

// The dashboard's banner, run from docs/app.js with a minimal page.
const app = readFileSync('docs/app.js', 'utf8').replace(/\r\n/g, '\n');
const FIELD_SOURCE = /var FIELD = (\{[\s\S]*?\});/.exec(app)[1];
const BANNER_SOURCE = /\n {2}function undatedNotice\(suspect\) \{[\s\S]*?\n {2}\}\n\n {2}function healthBanner\(node, data\) \{[\s\S]*?\n {2}\}\n/.exec(app)[0];
function dashboardBanner(health) {
  const banner = {hidden: true, text: [], set textContent(value) { this.text = value ? [value] : []; }, appendChild(child) { this.text.push(child.text); }};
  vm.runInNewContext(BANNER_SOURCE + '\nhealthBanner(node, data);', {
    node: {querySelector: () => banner}, data: {health}, FIELD: vm.runInNewContext('(' + FIELD_SOURCE + ')'),
    el: (tag, cls, text) => ({text}), document: {createTextNode: text => ({text})},
  });
  return banner.hidden ? null : banner.text.join('');
}

test('the dashboard banner says an undated change reads N/A, whatever the edition\'s status', () => {
  const why = 'SSE Composite change reads N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.';
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag('sseCompositeChange')]}), 'Data check. ' + why);
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['GDP'], suspect: [sessionFlag('sseCompositeChange')]}), 'Partial data. Some sources were unavailable this run. ' + why);
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag('sp500Change'), sessionFlag('dowJonesChange')]}),
    'Data check. S&P 500 change, Dow change read N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.');
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [{field: 'goldChange', value: '+12.00%', bound: 10}, sessionFlag('hangSengChange')]}),
    'Data check. goldChange (+12.00%) moved unusually. Treat these readings with care until confirmed. Hang Seng change reads N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.');
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: []}), null);
});
