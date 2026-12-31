import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {validateDashboardFile} from '../.github/scripts/validate-dashboard-data.mjs';
import {assessDashboardFile} from '../.github/scripts/check-freshness.mjs';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {feed, item, lastBrief, listing, publishers, refused} from './helpers/publishers.mjs';
import MP_SOURCES from '../src/n8n/source-credits.js';
import {approvedPayload} from './dashboard-contract-fixtures.mjs';

// The gate for a brief of official figures (schema 3, W80). It writes the words again from the file's own numbers and lets
// through what a brief may show and nothing else, so that a figure whose publisher keeps it cannot reach the page again
// by mistake, and no label, unit, period or credit can part from its figure (W89).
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

// W89: the gate once refused every brief with a release of the labour department, because the credits did not say that it
// has any. So a day on which everybody has one goes through the gate, and the two lists of publishers are held together.
test('a brief that lists a release of every publisher is accepted, and credits them all', async () => {
  const at = 'Wed, 23 Dec 2026 10:00:00 EST', planned = '2026-12-23T13:30:00Z', october = {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'};
  const labour = {lastUs: lastBrief(RUN.US, {months: october}), calendar: {events: ['cpi', 'empsit'].map(name => ({id: 'us-' + name + '-2026-11', utc: planned})), notices: []}};
  const everybody = await written('US', {...labour, fed: feed(item({title: 'Federal Reserve issues FOMC statement', at, link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261223a.htm'})),
    census: feed(item({title: 'New Home Sales', at, text: '<p>Sales were unchanged.<p><br>November 2026: 0.0% Change<br></p>'}))});
  const bureau = await written('CN', {list: [listing(['2026-12-28', '2026年11月份居民消费价格同比上涨0.4%', 't20261228_1'], ['2026-12-28', '2026年1—11月份全国规模以上工业企业利润增长1.0%', 't20261228_2'])]});
  for (const [edition, data, releases] of [['US', everybody, 6], ['CN', bureau, 2]]) {
    accepted(data);
    assert.equal(data.officialReleases.items.length, releases);
    assert.deepEqual([...new Set(data.officialReleases.items.map(({publisher}) => publisher))].sort(), MP_SOURCES.releasedBy(edition).sort());
  }
  // Without its two figures the department is still credited for its releases, with its sentence and the day of access.
  const {figures: {gdp, yields}} = everybody, releases = {...everybody.officialReleases, items: everybody.officialReleases.items.filter(({publisher}) => publisher === 'BLS')};
  const [, , department] = MP_SOURCES.credited('US', {figures: {gdp, yields}, releases, now: new Date(RUN.US)});
  assert.deepEqual([department.name, department.note, department.statement.slice(0, 7)], ['US Bureau of Labor Statistics', 'accessed Dec 24, 2026', 'BLS.gov']);
});

test('a list of releases from before gaps, open figures and days were kept has a file without any, and it is accepted', async () => {
  for (const edition of ['US', 'CN']) {
    const {data} = await runFetch(edition, publishers(edition, RUN[edition]), RUN[edition]), {gaps, pending, memory: {days, plans, newest, ...memory}, ...list} = data.officialReleases;
    const {payload} = writeBrief(edition, {...data, officialReleases: {...list, memory}}, {now: new Date(RUN[edition]).toISOString()});
    assert.deepEqual([payload.officialReleases.gaps, payload.officialReleases.pending, payload.officialReleases.memory.days, payload.officialReleases.memory.plans], [[], {}, {}, {}]);
    accepted(payload);
    // The fetch itself writes all of them, so there was something to leave out.
    assert.deepEqual([gaps, pending, typeof days, plans, newest], [[], {}, 'object', {}, {}]);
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

test('an index, a valuation, a mood gauge and any other figure without a definition are refused, wherever they stand', () => {
  const row = {label: 'S&P 500', value: '7,000.00', change: '+0.10%', note: 'Dec 28'};
  for (const [edition, id, label] of [['US', 'markets', 'S&P 500'], ['US', 'markets', 'VIX'], ['US', 'economy', 'CPI'], ['US', 'rates', 'Shiller CAPE'], ['CN', 'markets', 'CSI 300'], ['CN', 'rates', 'Loan prime rate'], ['CN', 'background', 'CSI 300 P/E']]) {
    const at = BRIEFS[edition].sections.findIndex(section => section.id === id), {rows} = BRIEFS[edition].sections[at];
    rejected(edition, data => data.sections[at].rows.push({...row, label}), `sections[${at}].rows: must have ${rows.length} entries`);
    rejected(edition, data => { data.sections[at].rows[0] = {...row, label}; }, `sections[${at}].rows[0].label: must be ${JSON.stringify(rows[0].label)}`);
  }
  rejected('US', data => data.sections.splice(3, 0, {id: 'valuation', icon: '⚖️', title: 'Valuation', rows: [row]}), 'sections: must have 6 entries');
  // As a number among the figures, with its words or without.
  for (const key of ['sp500', 'vix', 'constructor', 'yuan']) rejected('US', data => { data.figures[key] = {at: '2026-12-23', value: 7}; }, `figures.${key}: does not belong here`);
  rejected('CN', data => { data.figures.stress = BRIEFS.US.figures.stress; data.sections.splice(1, 0, sectionOf(BRIEFS.US, 'stress')); }, 'figures.stress: does not belong here');
  rejected('US', data => { data.figures.gold.index = 7000; }, 'figures.gold.index: does not belong here');
  // The fields of the briefs before it, and private ones.
  for (const field of ['screener', 'facts', 'analysis', 'watchlist', 'fearGreed', 'longTermReading', 'news', 'dashboard']) rejected('US', data => { data[field] = {}; }, 'payload.' + field + ': unexpected field');
  rejected('US', data => { data.health.failed = [{source: 'gold', msg: 'x'}]; }, 'health.failed: does not belong here');
  rejected('US', data => { data.trackRecord.accuracy = '7/19'; }, 'trackRecord.accuracy: unexpected field');
  // What the market did on the day of a call is an index's figure.
  assert.ok(!JSON.stringify(BRIEFS).includes('1.11%') && !JSON.stringify(BRIEFS).includes('2.22%'));
  rejected('US', data => { data.history[0].actualChange = '+0.10%'; }, 'history[0].actualChange: unexpected field');
});

test('a label, a unit, a day, a period, a change and an explanation are those of their figure', () => {
  // Each place in the words of the two briefs, with something that could stand there by mistake: L's cases are among them.
  const WRONG = {
    US: [['rates', 0, 'name', '30-year yield'], ['rates', 0, 'label', '2-year Treasury'], ['rates', 0, 'value', '4.94'], ['rates', 0, 'value', 'N/A'], ['rates', 0, 'note', 'latest'], ['rates', 0, 'note', 'Dec 22'], ['rates', 2, 'value', '+0.40'],
      ['rates', 3, 'note', 'Dec 10'], ['markets', 0, 'change', '+0.20%'], ['markets', 0, 'note', 'Dec 18'], ['markets', 1, 'value', '$3,500'], ['markets', 2, 'value', '$80.50 per troy ounce'], ['economy', 0, 'note', 'Q3 2026'], ['economy', 1, 'label', 'Core consumer prices, 12-month change'],
      ['economy', 1, 'note', 'Oct 2026'], ['economy', 2, 'value', '4.3%']],
    CN: [['rates', 0, 'name', '30-year yield'], ['rates', 0, 'label', '10-year Treasury'], ['rates', 0, 'value', '1.62'], ['rates', 0, 'note', 'latest'], ['markets', 0, 'label', 'US dollars per yuan'], ['markets', 0, 'text', 'Yuan stronger against the dollar'],
      ['economy', 2, 'label', 'Services PMI'], ['economy', 2, 'value', '49.8%'], ['background', 0, 'note', '2025'], ['background', 1, 'label', 'Unemployment rate']],
  };
  for (const [edition, places] of Object.entries(WRONG)) {
    for (const [id, i, field, value] of places) {
      const at = BRIEFS[edition].sections.findIndex(section => section.id === id), path = `sections[${at}].rows[${i}].${field}`;
      rejected(edition, data => { data.sections[at].rows[i][field] = value; }, path);
      if (field !== 'name') rejected(edition, data => { delete data.sections[at].rows[i][field]; }, path + ': required');
    }
  }
  rejected('US', data => { sectionOf(data, 'stress').text = 'Credit is easier to obtain.'; }, 'sections[1].text');
  rejected('CN', data => { delete sectionOf(data, 'economy').text; }, 'sections[2].text: required');
  // The number without its words, and the words without their number.
  for (const [key, change] of [['cpi', {value: 9.9}], ['cpi', {at: '2026-10'}], ['gdp', {estimate: 'advance'}], ['yields', {y2: 4.99}], ['gold', {before: 3601}], ['dollar', {beforeAt: '2026-12-16'}], ['stress', {value: 1.4}], ['fedRange', {at: '2026-12-11'}]]) {
    rejected('US', data => { Object.assign(data.figures[key], change); }, 'sections[');
    rejected('US', data => { delete data.figures[key]; }, 'sections');
  }
  // A number that does not fit its definition does not stand, whatever the words are.
  for (const [key, change] of [['cpi', {value: '3.1'}], ['cpi', {at: 'latest'}], ['cpi', {at: '2027-01'}], ['yields', {y10: 1.86e9}], ['stress', {at: '2026-11-01'}], ['gdp', {estimate: 'final'}]]) rejected('US', data => { Object.assign(data.figures[key], change); }, 'figures.' + key);
});

test('whoever supplied a figure or a release is credited as they ask, and nobody else', () => {
  const NAMES = {US: ['Federal Reserve', 'US Treasury', 'Office of Financial Research', 'US Bureau of Economic Analysis', 'World Bank', 'US Bureau of Labor Statistics'],
    CN: ['中华人民共和国财政部 (Ministry of Finance)', 'National Bureau of Statistics of China (www.stats.gov.cn)', 'European Central Bank', 'World Bank']};
  for (const [edition, names] of Object.entries(NAMES)) {
    assert.deepEqual(BRIEFS[edition].credits.map(({name}) => name), names);
    names.forEach((name, i) => {
      rejected(edition, data => { data.credits.splice(i, 1); }, 'credits: must have ' + names.length + ' entries');
      rejected(edition, data => data.credits.push(data.credits[i]), 'credits: must have ' + names.length + ' entries');
      for (const field of Object.keys(BRIEFS[edition].credits[i])) rejected(edition, data => { delete data.credits[i][field]; }, `credits[${i}].${field}: required`);
    });
  }
  // The labour department asks for the day of the access, with the year, and for a sentence of its own. The World Bank's
  // licence asks for its name and its page.
  const at = name => NAMES.US.indexOf(name), labour = at('US Bureau of Labor Statistics'), bank = at('World Bank');
  assert.deepEqual([BRIEFS.US.credits[labour].note, BRIEFS.US.credits[labour].statement.slice(0, 20)], ['accessed Dec 24, 2026', 'BLS.gov cannot vouch']);
  rejected('US', data => { data.credits[labour].note = 'accessed Dec 24'; }, `credits[${labour}].note: must be "accessed Dec 24, 2026"`);
  rejected('US', data => { data.credits[labour].note = 'accessed Dec 23, 2026'; }, `credits[${labour}].note`);
  rejected('US', data => { data.credits[labour].statement = 'BLS vouches for this.'; }, `credits[${labour}].statement`);
  rejected('US', data => { data.credits[bank].licence.url = 'https://example.org/'; }, `credits[${bank}].licence.url`);
  rejected('US', data => { data.credits[0].url = 'javascript:alert(1)'; }, 'credits[0].url');
  // What a publisher supplied: the names of its shown figures, each with the publisher's own page.
  rejected('US', data => { data.credits[0].supplied[0].url = 'https://example.org/'; }, 'credits[0].supplied[0].url');
  rejected('US', data => { data.credits[bank].supplied.pop(); }, `credits[${bank}].supplied: must have 2 entries`);
  rejected('US', data => { data.credits[bank].supplied[0].name = 'Silver'; }, `credits[${bank}].supplied[0].name: must be "Gold (Pink Sheet, Nov 2026)"`);
  // A release brings its publisher's credit, also where that publisher supplies no figure.
  const [release] = BRIEFS.US.officialReleases.items;
  rejected('US', data => data.officialReleases.items.push({...release, publisher: 'Census Bureau', from: 'Census Bureau, Dec 23'}), 'credits: must have 7 entries');
  for (const publisher of ['A news agency', 'National Bureau of Statistics', 'constructor', '']) rejected('US', data => { data.officialReleases.items[0].publisher = publisher; }, 'officialReleases.items[0].publisher');
  // No release is listed before it is out, and a figure that waits for its release is not shown (W89).
  rejected('US', data => { data.officialReleases.items[0].published = '2026-12-24T13:00:31.000Z'; }, 'officialReleases.items[0].published: must not be later than the brief');
  for (const key of ['gdp', 'cpi', 'unemployment']) rejected('US', data => { Object.assign(data.officialReleases, {gaps: ['a publisher'], notes: ['Not read: a publisher.'], pending: {[key]: 'unread'}}); }, `figures.${key}: does not belong here`);
});

test('a release names its publisher and the day it came out there, and the labour department\'s only the planned one', async () => {
  const at = 'Wed, 23 Dec 2026 23:30:00 EST', october = {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'};
  const data = await written('US', {lastUs: lastBrief(RUN.US, {months: october}), calendar: {events: [{id: 'us-cpi-2026-11', utc: '2026-12-23T13:30:00Z'}, {id: 'us-empsit-2026-11', utc: '2026-12-23T13:30:00Z'}]},
    fed: feed(item({title: 'Federal Reserve issues FOMC statement', at, link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261223a.htm'}))}), {items} = data.officialReleases;
  accepted(data);
  assert.deepEqual(items.map(({from, published}) => [from, published]), [['Federal Reserve, Dec 23', '2026-12-24T04:30:00.000Z'], ['BLS, scheduled for Dec 23', null], ['BLS, scheduled for Dec 23', null], ['BEA, Dec 23', '2026-12-23T13:30:00.000Z'], ['BEA, Dec 23', '2026-12-23T13:30:00.000Z']]);
  const with1 = (i, change) => check({...data, officialReleases: {...data.officialReleases, items: items.map((one, k) => (k === i ? {...one, ...change} : one))}}, 'US').errors;
  assert.deepEqual([with1(0, {from: 'Federal Reserve, Dec 23 (may repeat an earlier post)'}), with1(0, {from: 'Federal Reserve, Dec 23 (missed by the last brief)'}), with1(1, {from: 'BLS, scheduled for Dec 23 (may repeat an earlier post)'})], [[], [], []], 'with a remark');
  for (const [i, change, field] of [[0, {from: 'Federal Reserve, Dec 24'}, 'from'], [0, {from: 'Federal Reserve'}, 'from'], [0, {from: 'BEA, Dec 23'}, 'from'], [0, {from: 'Federal Reserve, Dec 23 at last'}, 'from'], [0, {published: '2026-12-22'}, 'from'],
    [0, {published: '2026-12-02'}, 'from'], [0, {published: null}, 'published'], [1, {from: 'BLS, scheduled for soon'}, 'from'], [1, {from: 'BLS, scheduled for'}, 'from'], [1, {from: 'BLS, scheduled for undefined'}, 'from'], [1, {from: 'BLS, undefined'}, 'from'],
    [0, {from: 'Federal Reserve, Dec 23 (at last)'}, 'from'], [0, {from: 'Federal Reserve, Dec 23 (missed by the last brief) (may repeat an earlier post)'}, 'from'], [0, {from: 7}, 'from'], [1, {from: 'BLS, scheduled for Dec 23 (on time)'}, 'from'], [1, {from: undefined}, 'from'],
    // What nobody says is not made up: neither a moment nor a day, nor that a brief missed it (W90).
    [1, {from: 'BLS, scheduled for Dec 23 (missed by the last brief)'}, 'from'],
    [1, {from: 'BLS, Dec 23'}, 'from'], [1, {published: '2026-12-23'}, 'published'], [1, {published: '2026-12-23T13:30:00.000Z'}, 'published'], [1, {from: 'BLS, Dec 23', published: '2026-12-23T13:30:00.000Z'}, 'published'], [1, {published: undefined}, 'published']]) {
    assert.ok(with1(i, change).some(error => error.startsWith(`officialReleases.items[${i}].${field}: must`)), JSON.stringify([change, with1(i, change)]));
  }
});

// The record that the next brief reads (W90): what the labour department had planned, and the newest period of each figure.
test('the period of each figure is on record, so that no later brief goes back behind it', () => {
  for (const [edition, data] of Object.entries(BRIEFS)) {
    assert.deepEqual(data.officialReleases.memory.newest, Object.fromEntries(Object.entries(data.figures).map(([key, {at}]) => [key, at])));
    for (const key of Object.keys(data.figures)) {
      rejected(edition, one => { delete one.officialReleases.memory.newest[key]; }, `officialReleases.memory.newest.${key}: must be the period of the figure`);
      rejected(edition, one => { one.officialReleases.memory.newest[key] = '2026-01'; }, `officialReleases.memory.newest.${key}: must be the period of the figure`);
    }
    for (const newest of [undefined, null, []]) rejected(edition, one => { one.officialReleases.memory.newest = newest; }, 'officialReleases.memory.newest');
    for (const extra of ['soon', '2026-1', '2026-Q5', 7, null]) rejected(edition, one => { one.officialReleases.memory.newest.extra = extra; }, 'officialReleases.memory.newest: holds an invalid entry');
    // That of a figure which this brief does not show is carried on.
    accepted({...data, officialReleases: {...data.officialReleases, memory: {...data.officialReleases.memory, newest: {...data.officialReleases.memory.newest, extra: '2026-Q3'}}}});
  }
  for (const plans of [undefined, null, [], {Unemployment: '2027-01-08T13:30:00.000Z'}, {'Unemployment|Dec 2026': '2027-01-08T13:30:00.000Z'}, {'Unemployment|2026-12': '2027-01-08'}, {'Unemployment|2026-12': null}]) rejected('US', one => { one.officialReleases.memory.plans = plans; }, 'officialReleases.memory.plans');
  // A listing whose time was lost says so, and nothing else stands in the place of a time.
  for (const time of ['before', 'before yesterday', 'before 2026-12-23', 'after 2026-12-23T13:00:30.000Z', ['2026-12-23T13:00:30.000Z'], 7]) rejected('US', one => { one.officialReleases.memory.shown['GDP|x'] = time; }, 'officialReleases.memory.shown: holds an invalid entry');
  const kept = structuredClone(BRIEFS.US);
  Object.assign(kept.officialReleases.memory, {plans: {'Unemployment|2026-12': '2027-01-08T13:30:00.000Z'}, shown: {'GDP|x': 'before 2026-12-23T13:00:30.000Z'}});
  accepted(kept);
});

test('a brief links only to its own free pages, and asks its own questions', () => {
  const at = {US: 4, CN: 4}, first = data => sectionOf(data, 'look').links[0].items[0];
  for (const edition of ['US', 'CN']) {
    assert.equal(BRIEFS[edition].sections[at[edition]].id, 'look');
    for (const url of ['https://fred.stlouisfed.org/series/VIXCLS', 'https://finance.yahoo.com/', 'http://fred.stlouisfed.org/series/SP500', 'https://www.hkex.com.hk/', 'javascript:alert(1)', '', null]) rejected(edition, data => { first(data).url = url; }, `sections[4].links[0].items[0].url`);
    rejected(edition, data => { sectionOf(data, 'look').ask = 'Which share will rise?'; }, 'sections[4].ask');
    rejected(edition, data => { delete sectionOf(data, 'look').ask; }, 'sections[4].ask: required');
  }
});

test('the sections stand once each and in their order, and never without a figure', () => {
  rejected('US', data => data.sections.reverse(), 'sections[0].id: must be "rates"');
  rejected('US', data => data.sections.push(sectionOf(data, 'record')), 'sections: must have 6 entries');
  // The posts leave the record to the page, so no file goes out without it.
  rejected('US', data => data.sections.pop(), 'sections: must have 6 entries');
  rejected('US', data => { data.sections.pop(); delete data.trackRecord; }, 'trackRecord: must be an object');
  rejected('US', data => { [data.sections[0], data.sections[2]] = [data.sections[2], data.sections[0]]; }, 'sections[0].id: must be "rates"');
  rejected('US', data => { sectionOf(data, 'rates').rows = []; }, 'sections[0].rows: must have 4 entries');
  rejected('US', data => { data.figures = {}; }, 'figures: must hold at least one figure');
  // Nothing but an empty section, as the only one.
  rejected('US', data => { Object.assign(data, {figures: {}, credits: [], sections: [{...sectionOf(data, 'rates'), rows: []}, ...data.sections.slice(-2)]}); }, 'figures: must hold at least one figure');
  rejected('US', data => { delete sectionOf(data, 'stress').ask; }, 'sections[1].ask: required');
  rejected('US', data => { sectionOf(data, 'rates').ask = 'Why?'; }, 'sections[0].ask: does not belong here');
  rejected('US', data => { sectionOf(data, 'record').text += ' 7 of 9 at 70%.'; }, 'sections[5].text');
});

test('health names what is missing, an outage is never published, and the record is a paused one', () => {
  rejected('US', data => data.health.missing.push('gold'), 'health.missing: must have 0 entries');
  rejected('US', data => { delete data.figures.gold; }, 'health.status: must be "DEGRADED"');
  for (const status of ['DEGRADED', 'OUTAGE', 'ok', null]) rejected('US', data => { data.health.status = status; }, 'health.status');
  rejected('US', data => { data.dateLabel = 'Wednesday, December 23, 2026'; }, 'dateLabel: must be "Thursday, December 24, 2026"');
  for (const status of ['active', 'delivered', null]) rejected('US', data => { data.trackRecord.status = status; }, 'trackRecord.status: must be paused');
  for (const phase of ['alpha', '', null, undefined]) rejected('US', data => { data.phase = phase; }, 'phase: must be beta');
  for (const field of ['since', 'upTo']) for (const day of [null, '2026-02-30x', 'Oct 19', 7]) rejected('US', data => { data.trackRecord[field] = day; }, 'trackRecord.' + field);
  for (const field of ['hits', 'misses', 'flat']) for (const calls of [-1, 1.5, '2', 101, null]) rejected('US', data => { data.trackRecord[field] = calls; }, `trackRecord.${field}: must be a number of calls`);
  // The sentence with the counts is written from them.
  rejected('US', data => { data.trackRecord.hits += 1; }, 'sections[5].text');
  for (const [change, message] of [[{date: 'Dec 22'}, 'must be a date'], [{result: 'won'}, 'must be hit, miss, flat or null'], [{sentiment: ''}, 'must be a nonempty bounded string']]) rejected('US', data => { Object.assign(data.history[0], change); }, message);
  rejected('US', data => { data.history = Array(31).fill(data.history[0]); }, 'must be a list of at most 30');
  // A record without a decided call has one sentence, and no list of calls is needed for it.
  for (const edition of ['US', 'CN']) {
    const none = {status: 'paused', since: '', upTo: '', hits: 0, misses: 0, flat: 0}, sections = BRIEFS[edition].sections.map(section => (section.id === 'record' ? {...section, text: 'Daily AI calls are paused.'} : section));
    accepted({...BRIEFS[edition], trackRecord: none, sections, history: []});
  }
});

test('while the workflow still has the former words, a copy of the former code lets its files through, and no mixture of the two', () => {
  // The two files as they would stand after a change of wording: here "10-year yield" and another day of access.
  const later = (file, name, [from, to]) => {
    const code = readFileSync('src/n8n/' + file, 'utf8');
    assert.equal(code.split(from).length, 2, from);
    return vm.runInNewContext(code.replace(from, to) + '\n' + name, {Intl});
  };
  const next = {brief: later('brief-sections.js', 'MP_BRIEF', ['{label: \'10-year Treasury\'', '{label: \'10-year yield\'']), sources: later('source-credits.js', 'MP_SOURCES', ['\'accessed \'', '\'read on \''])};
  const now = later('brief-sections.js', 'MP_BRIEF', ['MP_BRIEF = (', 'MP_BRIEF = (']), former = {brief: now, sources: later('source-credits.js', 'MP_SOURCES', ['MP_SOURCES = (', 'MP_SOURCES = ('])};
  const errors = (data, writers) => validateBrief(data, {edition: 'US', now: RUN.US, writers}).errors, changed = structuredClone(BRIEFS.US);
  changed.sections[0].rows[0].label = '10-year yield';
  for (const writers of [[former, next], [next, former]]) assert.notDeepEqual(errors(changed, writers), [], 'the label of one and the credits of the other');
  for (const credit of changed.credits) if (credit.note) credit.note = credit.note.replace('accessed', 'read on');
  assert.deepEqual([errors(changed, [next]), errors(changed, [next, former]), errors(BRIEFS.US, [next, former])], [[], [], []]);
  assert.match(errors(BRIEFS.US, [next]).join(' '), /sections\[0\]\.rows\[0\]\.label: must be "10-year yield"/, 'without the copy the running workflow could not publish');
  assert.match(errors(changed, [former]).join(' '), /sections\[0\]\.rows\[0\]\.label: must be "10-year Treasury"/);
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
      const written = ['dateLabel', 'health', 'figures', 'sections', 'credits'].includes(path[0]);
      for (const odd of ODD) {
        const data = structuredClone(brief), parent = path.slice(0, -1).reduce((at, key) => at[key], data), last = path.at(-1), before = JSON.stringify(parent[last]), place = path.join('.') + ' = ' + JSON.stringify(odd);
        parent[last] = odd;
        const {ok} = check(data, edition);
        // In what readers see, no value can be another one.
        if (written) assert.equal(ok, JSON.stringify(odd) === before, place);
      }
      // A field that is gone is missed. Of the memory only the next brief knows what it needs.
      const data = structuredClone(brief), parent = path.slice(0, -1).reduce((at, key) => at[key], data);
      if (Array.isArray(parent)) continue;
      delete parent[path.at(-1)];
      if (!path.includes('memory')) assert.equal(check(data, edition).ok, false, path.join('.') + ' is gone');
    }
  }
});
