import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {newsPresentation} from '../docs/dashboard-state.mjs';
import policy from '../src/n8n/analysis-policy.js';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {approvedPayload} from './dashboard-contract-fixtures.mjs';

// W38: an index change that could not be dated as two consecutive sessions reaches readers as N/A with the reason, never
// as a number and never as "moved unusually". Since W80 the briefs show no index. The page and the data contract keep
// the rule for the briefs that did.
const sessionFlag = (field, reason = 'the 2026-09-09 session is missing from the series') => ({field, check: 'session', value: 'N/A', bound: 0, reason});
const NOW = Date.parse('2026-09-10T12:05:00Z');
// A China brief whose Shanghai change was withheld: the index keeps its row, its level and an N/A.
function withheldBrief() {
  const data = approvedPayload('CN');
  data.facts = {...data.facts, sseComposite: '3,639.60', szseComponent: '10,813.23', szseComponentChange: '+0.07%'};
  data.screener.push({label: 'SSE Composite', factKey: 'sseCompositeChange', value: '3,639.60', change: 'N/A'}, {label: 'SZSE Component', factKey: 'szseComponentChange', value: '10,813.23', change: '+0.07%'});
  data.health.suspect = [sessionFlag('sseCompositeChange')];
  return data;
}
const errorsAfter = change => {
  const data = withheldBrief();
  change(data);
  return validateDashboardData(data, {edition: 'CN', now: NOW}).errors;
};
const row = data => data.screener.find(item => item.factKey === 'sseCompositeChange');

test('every dashboard script parses as a module', () => {
  for (const file of readdirSync('docs').filter(name => /\.(m?js)$/.test(name))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--input-type=module', '--check'], {input: readFileSync('docs/' + file), stdio: 'pipe'}), file);
  }
});

test('the validator rejects an undated change that still carries a number, or a flag without its reason', () => {
  assert.deepEqual(errorsAfter(() => {}), []);
  for (const [change, error] of [
    [data => { data.facts.sseCompositeChange = '+0.58%'; }, 'facts.sseCompositeChange: must be unavailable when its session pair is unconfirmed'],
    [data => { data.health.suspect[0].value = '+0.58%'; }, 'health.suspect[0].value: must be N/A for an undated change'],
    [data => { data.health.suspect[0].bound = 15; }, 'health.suspect[0].bound: must be 0 for an undated change'],
    [data => { delete data.health.suspect[0].reason; }, 'health.suspect[0].reason: must be a nonempty bounded string'],
  ]) assert.ok(errorsAfter(change).includes(error), error);
});

test('the validator accepts an N/A row only under its session flag and with its confirmed level', () => {
  for (const [name, change] of [
    ['no flag', data => { data.health.suspect = []; }],
    ['another field\'s flag', data => { data.health.suspect[0].field = 'hangSengChange'; }],
    ['a level that differs from its fact', data => { row(data).value = '3,600.00'; }],
    ['a number in place of N/A', data => { row(data).change = '+0.58%'; }],
    ['an empty change', data => { row(data).change = ''; }],
  ]) assert.notDeepEqual(errorsAfter(change), [], name);
});

// The dashboard's banner, run from docs/app.js with a minimal page.
const app = readFileSync('docs/app.js', 'utf8').replace(/\r\n/g, '\n');
const FIELD_SOURCE = /var FIELD = (\{[\s\S]*?\});/.exec(app)[1];
const BANNER_SOURCE = /\n {2}function undatedNotice\(suspect\) \{[\s\S]*?\n {2}function healthBanner\(node, data\) \{[\s\S]*?\n {2}\}\n/.exec(app)[0];
function dashboardBanner(health, news = {news: [{title: 'A headline'}]}) {
  const banner = {hidden: true, text: [], set textContent(value) { this.text = value ? [value] : []; }, appendChild(child) { this.text.push(child.text); }};
  vm.runInNewContext(BANNER_SOURCE + '\nhealthBanner(node, data);', {
    node: {querySelector: () => banner}, data: {health, ...news}, newsPresentation, FIELD: vm.runInNewContext('(' + FIELD_SOURCE + ')'),
    el: (tag, cls, text) => ({text}), document: {createTextNode: text => ({text})},
  });
  return banner.hidden ? null : banner.text.join('');
}

// W71: until then the post had names for the six index changes only, and would have printed "goldChange".
test('every change that a brief could withhold or question has a plain name on the page', () => {
  const names = vm.runInNewContext('(' + FIELD_SOURCE + ')'), changes = ['US', 'CN'].flatMap(edition => policy.factKeysFor(edition)).filter(key => key.endsWith('Change'));
  assert.ok(changes.length >= 12, changes.join());
  for (const key of changes) assert.match(dashboardBanner({status: 'OK', missing: [], suspect: [sessionFlag(key)]}), new RegExp('^Data check\\. ' + names[key] + ' reads N/A: '), key);
});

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

test('the banner of a brief of official figures names what is missing, and an unread list of releases apart from it (W80)', () => {
  const brief = status => ({schemaVersion: 3, edition: 'US', officialReleases: {status, items: [], notes: []}});
  assert.equal(dashboardBanner({status: 'OK', missing: []}, brief('quiet')), null);
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['gold', 'oil']}, brief('quiet')), 'Partial data. Not available for this brief: gold, oil.');
  const why = 'The official publishers could not be read for this brief, so it lists no releases.';
  assert.equal(dashboardBanner({status: 'OK', missing: []}, brief('failed')), 'Releases unavailable. ' + why);
  assert.equal(dashboardBanner({status: 'DEGRADED', missing: ['GDP']}, brief('failed')), 'Partial data. Not available for this brief: GDP. ' + why);
});
