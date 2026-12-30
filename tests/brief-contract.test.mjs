import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {validateDashboardFile} from '../.github/scripts/validate-dashboard-data.mjs';
import {assessDashboardFile} from '../.github/scripts/check-freshness.mjs';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {publishers, refused} from './helpers/publishers.mjs';
import {approvedPayload} from './dashboard-contract-fixtures.mjs';

// The gate for a brief of official figures (schema 3, W80). It lets through what a brief may show and nothing else, so
// that a figure whose publisher keeps it cannot reach the page again by mistake.
const RUN = {US: Date.parse('2026-12-24T13:00:30Z'), CN: Date.parse('2026-12-28T08:30:30Z')};
// The record behind the page: calls and grades as the ledger keeps them, with the market's change in the grade.
const STATE = Object.fromEntries(['mpLedger', 'mpTrackRecord'].map(kept => [kept, Object.fromEntries(['US', 'CN'].map(edition => [edition, [
  {date: '2026-10-19', sentiment: 'Neutral', phase: 'beta', priorDate: '2026-10-19', scoredDate: '2026-10-20', result: 'hit', actualChange: '-1.11%'},
  {date: '2026-12-22', sentiment: 'Bearish', phase: 'beta', priorDate: '2026-12-22', scoredDate: '2026-12-23', result: 'miss', actualChange: '+2.22%'}]]))]));
const written = async (edition, changes) => writeBrief(edition, (await runFetch(edition, publishers(edition, RUN[edition], changes), RUN[edition])).data, {state: STATE, now: new Date(RUN[edition]).toISOString()}).payload;
const BRIEFS = {US: await written('US'), CN: await written('CN')};

const check = (data, edition = data?.edition) => validateBrief(data, {edition, now: RUN[edition] ?? RUN.US});
const accepted = data => assert.deepEqual(check(data).errors, []);
// One change to a good brief, and what the gate says of it.
function rejected(edition, change, message) {
  const data = structuredClone(BRIEFS[edition]);
  change(data);
  const {ok, errors} = check(data, edition);
  assert.ok(!ok && errors.some(error => error.includes(message)), message + ' / ' + errors.join('; '));
}
const sectionOf = (data, id) => data.sections.find(section => section.id === id);

test('what the two editions write is accepted, with releases and without, and with figures missing', async () => {
  // The US brief of 24 December 2026 has two new releases in these answers.
  assert.deepEqual([BRIEFS.US.officialReleases.status, BRIEFS.CN.officialReleases.status], ['delivered', 'quiet']);
  for (const data of Object.values(BRIEFS)) accepted(data);
  for (const [edition, changes, status] of [['US', {fed: refused, gdp: refused, income: refused}, 'partial'], ['CN', {list: []}, 'failed'], ['US', {treasury: refused, stress: refused, prices: refused, fedRange: refused}, 'delivered'],
    ['CN', {yuan: refused, bond: refused, prices: refused}, 'quiet']]) {
    const data = await written(edition, changes);
    assert.deepEqual([data.officialReleases.status, data.health.status], [status, 'DEGRADED']);
    accepted(data);
  }
});

test('as a file it is told apart from the briefs before it, and stands only under its own edition\'s name', () => {
  const file = (data, name, options = {}) => validateDashboardFile(JSON.stringify(data), name, {now: RUN.CN, ...options});
  for (const [edition, data] of Object.entries(BRIEFS)) {
    const result = file(data, 'latest-' + edition.toLowerCase() + '.json');
    assert.deepEqual([result.ok, result.mode], [true, 'schema-v3']);
    assert.equal(file(data, 'latest-' + (edition === 'US' ? 'cn' : 'us') + '.json').ok, false);
  }
  // Neither format passes as the other, and there is no fourth.
  assert.equal(file({...BRIEFS.US, schemaVersion: 2}, 'latest-us.json').ok, false);
  assert.equal(file({...approvedPayload(), schemaVersion: 3}, 'latest-us.json').ok, false);
  for (const schemaVersion of [1, 4, '3', null, undefined]) assert.equal(file({...BRIEFS.US, schemaVersion}, 'latest-us.json', {allowHistorical: true}).ok, false);
});

test('the watchdog counts it as the day\'s publication, and a damaged one as none', () => {
  const seen = data => { const {valid, stale, contractMode} = assessDashboardFile('us', JSON.stringify(data), new Date('2026-12-24T14:00:00Z')); return [valid, stale, contractMode]; };
  assert.deepEqual(seen(BRIEFS.US), [true, false, 'schema-v3']);
  assert.deepEqual(seen({...BRIEFS.US, credits: []}), [false, true, undefined]);
});

test('an index, a valuation, a mood gauge and any other figure outside the list are refused, wherever they stand', () => {
  const row = {label: 'S&P 500', value: '7,000.00', change: '+0.10%', note: 'Dec 28'};
  for (const [label, id] of [['S&P 500', 'markets'], ['VIX', 'markets'], ['Bitcoin', 'markets'], ['Gold', 'markets'], ['CPI', 'economy'], ['10Y', 'markets'], ['Shiller CAPE', 'rates'], ['US dollar, Fed index ', 'markets']]) {
    rejected('US', data => sectionOf(data, id).rows.push({...row, label}), 'is no figure that this brief may show');
  }
  for (const label of ['CSI 300', 'CSI 300 P/E', 'Loan prime rate', 'Hang Seng', 'Oil WTI, November average']) rejected('CN', data => sectionOf(data, 'markets').rows.push({...row, label}), 'is no figure that this brief may show');
  rejected('US', data => data.sections.splice(3, 0, {id: 'valuation', icon: '⚖️', title: 'Valuation', rows: [row]}), 'unknown section');
  // The fields of the briefs before it, and private ones.
  for (const field of ['screener', 'facts', 'analysis', 'watchlist', 'fearGreed', 'longTermReading', 'news', 'dashboard']) rejected('US', data => { data[field] = {}; }, 'payload.' + field + ': unexpected field');
  rejected('US', data => { data.health.failed = [{source: 'gold', msg: 'x'}]; }, 'health.failed: unexpected field');
  rejected('US', data => { data.trackRecord.accuracy = '7/19'; }, 'trackRecord.accuracy: unexpected field');
  // What the market did on the day of a call is an index's figure.
  assert.ok(!JSON.stringify(BRIEFS).includes('1.11%') && !JSON.stringify(BRIEFS).includes('2.22%'));
  rejected('US', data => { data.history[0].actualChange = '+0.10%'; }, 'history[0].actualChange: unexpected field');
});

test('a figure needs its day or period and the credit that its publisher asks for', () => {
  const first = (id, change) => data => change(sectionOf(data, id).rows[0]);
  rejected('US', first('rates', row => { delete row.note; }), 'must name its day or period');
  rejected('US', first('economy', row => { row.note = ' '; }), 'must be a nonempty bounded string');
  rejected('US', first('rates', row => { row.value = 'N/A'; }), 'must be a figure');
  for (const change of ['+1.8', 'N/A', '', '-0.00%', '+0.0%', '1.86e9%', '▲ +0.1%']) rejected('US', first('markets', row => { row.change = change; }), 'must be a change in percent');
  for (const [edition, name] of [['US', 'Federal Reserve'], ['US', 'US Treasury'], ['US', 'World Bank'], ['US', 'US Bureau of Economic Analysis'], ['US', 'US Bureau of Labor Statistics'], ['US', 'Office of Financial Research'],
    ['CN', 'European Central Bank'], ['CN', 'World Bank'], ['CN', 'National Bureau of Statistics of China (www.stats.gov.cn)'], ['CN', '中华人民共和国财政部 (Ministry of Finance)']]) {
    rejected(edition, data => { data.credits = data.credits.filter(credit => credit.name !== name); }, 'must credit ' + name);
  }
  rejected('US', data => { data.credits.push(data.credits[0]); }, 'duplicate');
  rejected('US', data => { data.credits[0].url = 'javascript:alert(1)'; }, 'credits[0].url');
  rejected('US', data => { data.credits.find(({licence}) => licence).licence.url = 'https://user:word@example.org/'; }, 'licence.url');
  // The publishers of the releases are credited too, also where they supply no figure.
  const [release] = BRIEFS.US.officialReleases.items;
  rejected('US', data => data.officialReleases.items.push({...release, publisher: 'Census Bureau'}), 'must name every publisher whose release is listed');
  rejected('US', data => data.officialReleases.items.push({...release, publisher: 'A news agency'}), 'must name every publisher whose release is listed');
});

test('a brief links only to the free pages on its list', () => {
  const first = data => sectionOf(data, 'look').links[0].items[0];
  for (const url of ['https://fred.stlouisfed.org/series/VIXCLS', 'https://finance.yahoo.com/', 'http://fred.stlouisfed.org/series/SP500', 'javascript:alert(1)', '', null]) rejected('US', data => { first(data).url = url; }, 'is no page that this brief may link to');
  rejected('CN', data => { first(data).url = 'https://www.hkex.com.hk/'; }, 'is no page that this brief may link to');
  rejected('CN', data => { first(data).url = 'https://fred.stlouisfed.org/series/SP500'; }, 'is no page that this brief may link to');
});

test('the sections stand once each and in their order, the stress index only in the US brief, and never without a figure', () => {
  rejected('US', data => data.sections.reverse(), 'must stand once each, in their order');
  rejected('US', data => data.sections.push(sectionOf(data, 'record')), 'must stand once each, in their order');
  rejected('US', data => { data.sections = data.sections.filter(({id}) => ['look', 'record'].includes(id)); }, 'must hold at least one figure');
  rejected('CN', data => {
    data.sections.splice(1, 0, sectionOf(BRIEFS.US, 'stress'));
    data.credits.push(BRIEFS.US.credits.find(({name}) => name === 'Office of Financial Research'));
  }, 'belongs to the US brief');
  rejected('US', data => { delete sectionOf(data, 'stress').ask; }, 'sections[1].ask: required');
  rejected('US', data => { sectionOf(data, 'rates').ask = 'Why?'; }, 'sections[0].ask: unexpected field');
  rejected('US', data => { sectionOf(data, 'markets').rows = Array(11).fill(sectionOf(data, 'markets').rows[0]); }, 'must be a list of at most 10');
  rejected('US', data => { sectionOf(data, 'record').text = 'x'.repeat(501); }, 'must be a nonempty bounded string');
});

test('health names what is missing, an outage is never published, and the record is a paused one', () => {
  rejected('US', data => data.health.missing.push('gold'), 'health.status');
  for (const status of ['DEGRADED', 'OUTAGE', 'ok', null]) rejected('US', data => { data.health.status = status; }, 'health.status');
  for (const status of ['active', 'delivered', null]) rejected('US', data => { data.trackRecord.status = status; }, 'trackRecord.status: must be paused');
  for (const phase of ['alpha', '', null, undefined]) rejected('US', data => { data.phase = phase; }, 'phase: must be beta');
  for (const field of ['since', 'upTo']) for (const day of [null, '2026-02-30x', 'Oct 19', 7]) rejected('US', data => { data.trackRecord[field] = day; }, 'trackRecord.' + field);
  for (const [change, message] of [[{date: 'Dec 22'}, 'must be a date'], [{result: 'won'}, 'must be hit, miss, flat or null'], [{sentiment: ''}, 'must be a nonempty bounded string']]) rejected('US', data => { Object.assign(data.history[0], change); }, message);
  rejected('US', data => { data.history = Array(31).fill(data.history[0]); }, 'must be a list of at most 30');
  for (const edition of ['US', 'CN']) accepted({...BRIEFS[edition], trackRecord: {...BRIEFS[edition].trackRecord, since: '', upTo: ''}, history: []});
});

test('the time and the edition are real', () => {
  for (const generatedAt of [null, '', '2026-12-24', '2026-12-24T13:00:30', '2026-02-31T01:00:00.000Z', '2026-12-24T13:05:30.001Z', '2019-12-31T13:00:00.000Z']) rejected('US', data => { data.generatedAt = generatedAt; }, 'generatedAt');
  rejected('US', data => { data.edition = 'CN'; }, 'edition');
  for (const edition of ['HK', 'constructor', null, 7]) rejected('US', data => { data.edition = edition; }, 'must be US or CN');
  rejected('US', data => { data.schemaVersion = 2; }, 'must be 3');
});

test('a file of any other shape is refused without a crash', () => {
  const ODD = [null, undefined, false, 0, 1, '', 'text', [], [null], [[]], {}, [{}], {id: 'constructor'}, [{id: 'constructor'}], [{id: '__proto__'}]];
  for (const value of ODD) assert.equal(check(value, 'US').ok, false, String(value));
  // Every value of a good brief, however deep, replaced by each of them.
  function* places(value, path = []) {
    if (path.length) yield path;
    if (value && typeof value === 'object') for (const key of Object.keys(value)) yield* places(value[key], [...path, key]);
  }
  for (const [edition, brief] of Object.entries(BRIEFS)) {
    for (const path of places(brief)) {
      for (const odd of ODD) {
        const data = structuredClone(brief), parent = path.slice(0, -1).reduce((at, key) => at[key], data), last = path.at(-1);
        parent[last] = odd;
        assert.doesNotThrow(() => check(data, edition), path.join('.') + ' = ' + JSON.stringify(odd));
      }
      // A field that is gone is missed, unless the brief may do without it.
      const data = structuredClone(brief), parent = path.slice(0, -1).reduce((at, key) => at[key], data);
      if (Array.isArray(parent)) continue;
      delete parent[path.at(-1)];
      const optional = ['name', 'change', 'note', 'text', 'of', 'licence', 'statement'].includes(path.at(-1)) || path.includes('memory');
      if (!optional) assert.equal(check(data, edition).ok, false, path.join('.') + ' is gone');
    }
  }
});
