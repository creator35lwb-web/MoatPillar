import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {newsPresentation} from '../docs/dashboard-state.mjs';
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
  assert.match(two.message, /Gold change \(\+12\.00%, exceeds ±10%\)\. Treat these readings with care until confirmed\./);
});

// W71: until then the post had names for the six index changes only, and would have printed "goldChange".
test('the post and the dashboard give every change that can be withheld or questioned the same plain name', () => {
  const names = vm.runInNewContext('(' + FIELD_SOURCE + ')');
  const policy = vm.runInNewContext(readFileSync('src/n8n/analysis-policy.js', 'utf8') + '\nMP_POLICY');
  const changes = ['US', 'CN'].flatMap(edition => [...policy.factKeysFor(edition)]).filter(key => key.endsWith('Change'));
  assert.ok(changes.length >= 12, changes.join());
  for (const key of new Set(changes)) {
    const {message} = chinaRun([sessionFlag(key)]);
    assert.ok(names[key] && message.includes('DATA CHECK</b> — ' + names[key].replace('&', '&amp;') + ' reads N/A'), key);
  }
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

// 2026-12-23: Yahoo's 22 Dec bar was empty, so three China changes read N/A. The post showed each level beside
// its N/A; the dashboard dropped the three rows, although its notice said that their changes "read N/A".
const rowsOf = payload => payload.screener.map(row => [row.label, row.value, row.change]);

test('an index whose change is withheld keeps its row, its level and an N/A', () => {
  const fields = ['sseCompositeChange', 'szseComponentChange', 'hangSengChange'];
  const data = {...groundTruth('CN'), sseComposite: '3,578.63', sseCompositeChange: 'N/A', szseComponent: '10,437.29', szseComponentChange: 'N/A',
    hangSeng: '22,593.49', hangSengChange: 'N/A', _health: {status: 'OK', missing: [], suspect: fields.map(field => sessionFlag(field, 'the 2026-12-22 close is empty'))}};
  const {payload} = pipeline('CN', validAnalysis('CN'), {data});
  assert.deepEqual(rowsOf(payload), [['CSI 300', '4702.03', '-2.00%'], ['SSE Composite', '3,578.63', 'N/A'], ['SZSE Component', '10,437.29', 'N/A'],
    ['Hang Seng', '22,593.49', 'N/A'], ['Gold', '$2000', '+0.30%']]);
  for (const field of fields) assert.ok(!Object.hasOwn(payload.facts, field), field + ' is not a fact');
  assert.deepEqual(validateDashboardData(payload, {edition: 'CN', now: NOW}).errors, []);
});

test('the US page keeps the S&P 500 and the Dow when both changes are withheld', () => {
  const data = {...groundTruth('US'), sp500: '7319.89', sp500Change: 'N/A', dowJones: '49898.44', dowJonesChange: 'N/A',
    _health: {status: 'OK', missing: [], suspect: [sessionFlag('sp500Change'), sessionFlag('dowJonesChange')]}};
  const analysis = {...validAnalysis('US'), claims: [{claim: 'Gold edged higher.', basedOn: ['goldChange'], direction: 'neutral'}]};
  const {payload, message} = pipeline('US', analysis, {data});
  assert.deepEqual(rowsOf(payload), [['S&P 500', '7319.89', 'N/A'], ['Dow Jones', '49898.44', 'N/A'], ['Gold', '$2000', '+0.30%']]);
  assert.deepEqual(validateDashboardData(payload, {edition: 'US', now: NOW}).errors, []);
  assert.match(message, /S&amp;P 500 change, Dow change read N\/A/);
});

test('without a session flag a missing change still omits its row, and N/A rows alone never publish', () => {
  const unflagged = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), sseComposite: '3,639.60', sseCompositeChange: 'N/A'}});
  assert.ok(!unflagged.payload.screener.some(row => row.label === 'SSE Composite'));
  const nothingPriced = {...groundTruth('CN'), csi300Change: 'N/A', gold: 'N/A', goldChange: 'N/A',
    _health: {status: 'OK', missing: [], suspect: [sessionFlag('csi300Change')]}};
  assert.equal(pipeline('CN', validAnalysis('CN'), {data: nothingPriced}).payload, null, 'the last published page stays');
});

test('the validator accepts an N/A row only under its session flag and with its confirmed level', () => {
  const base = chinaRun([sessionFlag('sseCompositeChange')]).payload;
  const row = payload => payload.screener.find(item => item.factKey === 'sseCompositeChange');
  assert.equal(row(base).change, 'N/A');
  for (const [name, mutate] of [
    ['no flag', p => { p.health.suspect = []; }],
    ['another field\'s flag', p => { p.health.suspect[0].field = 'hangSengChange'; }],
    ['a level that differs from its fact', p => { row(p).value = '3,600.00'; }],
    ['a number in place of N/A', p => { row(p).change = '+0.58%'; }],
    ['an empty change', p => { row(p).change = ''; }],
  ]) {
    const payload = structuredClone(base); mutate(payload);
    assert.equal(validateDashboardData(payload, {edition: 'CN', now: NOW}).ok, false, name);
  }
});

// The dashboard's banner, run from docs/app.js with a minimal page.
const app = readFileSync('docs/app.js', 'utf8').replace(/\r\n/g, '\n');
const FIELD_SOURCE = /var FIELD = (\{[\s\S]*?\});/.exec(app)[1];
const BANNER_SOURCE = /\n {2}function undatedNotice\(suspect\) \{[\s\S]*?\n {2}\}\n\n {2}function healthBanner\(node, data\) \{[\s\S]*?\n {2}\}\n/.exec(app)[0];
function dashboardBanner(health, news = {news: [{title: 'A headline'}]}) {
  const banner = {hidden: true, text: [], set textContent(value) { this.text = value ? [value] : []; }, appendChild(child) { this.text.push(child.text); }};
  vm.runInNewContext(BANNER_SOURCE + '\nhealthBanner(node, data);', {
    node: {querySelector: () => banner}, data: {health, ...news}, newsPresentation, FIELD: vm.runInNewContext('(' + FIELD_SOURCE + ')'),
    el: (tag, cls, text) => ({text}), document: {createTextNode: text => ({text})},
  });
  return banner.hidden ? null : banner.text.join('');
}

test('the dashboard banner says an undated change reads N/A, whatever the edition\'s status', () => {
  const why = 'SSE Composite change reads N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.';
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag('sseCompositeChange')]}), 'Data check. ' + why);
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['GDP'], suspect: [sessionFlag('sseCompositeChange')]}), 'Partial data. Not available this run: GDP. ' + why);
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag('sp500Change'), sessionFlag('dowJonesChange')]}),
    'Data check. S&P 500 change, Dow change read N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.');
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [{field: 'goldChange', value: '+12.00%', bound: 10}, sessionFlag('hangSengChange')]}),
    'Data check. Gold change (+12.00%) moved unusually. Treat these readings with care until confirmed. Hang Seng change reads N/A: the previous session\'s close could not be confirmed, and no change is measured from another day.');
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: []}), null);
});

test('the dashboard banner names what a partial brief lacks, as the post does (W62)', () => {
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['monthly CPI', 'PPI', 'PMI'], suspect: []}), 'Partial data. Not available this run: monthly CPI, PPI, PMI.');
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: [], suspect: []}), 'Partial data. Some sources were unavailable this run.');
});

test('the dashboard banner reports a news source that could not be read, beside any other notice (W76)', () => {
  const missed = {news: [], newsCoverage: {source: 'Google News', status: 'failed'}};
  const why = 'Google News could not be read for this brief, so it has no headlines.';
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: []}, missed), 'News unavailable. ' + why);
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['GDP'], suspect: []}, missed), 'Partial data. Not available this run: GDP. ' + why);
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag('hangSengChange')]}, missed),
    'Data check. Hang Seng change reads N/A: the previous session\'s close could not be confirmed, and no change is measured from another day. ' + why);
  // A quiet day is told in the headlines section, not in the banner.
  assert.equal(dashboardBanner({status: 'OK', missing: [], suspect: []}, {news: [], newsCoverage: {source: 'Google News', status: 'empty'}}), null);
});
