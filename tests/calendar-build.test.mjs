import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assemble, buildCalendar, eventsFromBea, eventsFromBls, eventsFromFed, eventsFromNbs, nbsCalendars, needsAttention, unconfirmed,
  validateCalendar} from '../scripts/build-calendar.mjs';

const config = JSON.parse(readFileSync('scripts/calendar-sources.json', 'utf8'));
// The tests never read docs/data/calendar.json: the job rewrites that file before it runs them.
const handSourced = JSON.parse(readFileSync('tests/fixtures/calendar/calendar-hand-sourced.json', 'utf8'));
const nbsTable = readFileSync('tests/fixtures/calendar/nbs-calendar-2026.html', 'utf8');
const secondList = JSON.parse(readFileSync('tests/fixtures/calendar/federal-indicator-dates-2027.json', 'utf8'));
const TODAY = '2026-12-30', NOW = new Date('2026-12-30T03:00:00Z');
const {bls, bea, fomc, nbs} = config;
const ids = events => events.map(e => e.id);
const byId = events => Object.fromEntries(events.map(e => [e.id, e]));

// Samples written in the shape of the publishers' own pages on 2026-12-30.
const GDP_STAMPS = ['2026-12-23T13:30:00+00:00', '2027-01-28T13:30:00+00:00', '2027-02-25T13:30:00+00:00', '2027-03-31T12:30:00+00:00',
  '2027-04-29T12:30:00+00:00', '2027-05-27T12:30:00+00:00', '2027-06-25T12:30:00+00:00', '2027-07-29T12:30:00+00:00', '2027-08-25T12:30:00+00:00',
  '2027-09-30T12:30:00+00:00', '2027-10-28T12:30:00+00:00', '2027-11-24T13:30:00+00:00', '2027-12-22T13:30:00+00:00'];
const beaFile = stamps => ({'Corporate Profits': {release_dates: ['2027-02-02T13:30:00+00:00']}, 'Gross Domestic Product': {release_dates: stamps}});
const meeting = (month, days, note = '') => '<div class="fomc-meeting--shaded row fomc-meeting" ">\n'
  + '<div class="fomc-meeting--shaded fomc-meeting__month col-xs-5 col-sm-3 col-md-2"><strong>' + month + '</strong></div>\n'
  + '<div class="fomc-meeting__date col-xs-4 col-sm-9 col-md-10 col-lg-1">' + days + '</div>\n<div class="col-xs-12 col-md-4 col-lg-2"> </div>\n'
  + '<div class="col-xs-12 col-md-4 col-lg-3"><br></div>\n<div class="col-xs-12 col-md-4 col-lg-4 fomc-meeting__minutes">' + note + '</div>\n</div>\n';
const block = (year, ...rows) => '<div class="panel-heading"><h4><a id="1">' + year + ' FOMC Meetings</a></h4></div>\n' + rows.join('')
  + '<div class="panel-footer">* Meeting associated with a Summary of Economic Projections.</div>\n';
const fedPage = block(2026, meeting('October', '27-28', '<p>Minutes: <a href="/x">HTML</a> (Released November 18, 2026)</p>'), meeting('December', '8-9*'))
  + block(2025, meeting('December', '9-10*'))
  + block(2027, meeting('January', '26-27'), meeting('March', '16-17*'), meeting('Apr/May', '30-1'), meeting('October', '26-27', '<p>Monetary Policy Strategy Meeting</p>'),
    meeting('August', '22 (notation vote)'));
const nbsList = '<li><a class="gl_hf" href="./202512/t20251226_1962154.html">1.Regular Press Release Calendar of NBS in 2026</a></li>\n'
  + '<li><a href="./202412/t20241231_1958129.html">2.Regular Press Release Calendar of NBS in 2025</a></li>\n'
  + '<li><a href="./202411/t20241101_1.html">3.Regular Press Release Calendar of NBS in 2025</a></li>\n'
  + '<li><a href="https://example.org/2027.html">Regular Press Release Calendar of NBS in 2027</a></li>';
const NBS_2026 = 'https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/202512/t20251226_1962154.html';
const answers = {[bea.data]: JSON.stringify(beaFile(GDP_STAMPS)), [fomc.source.url]: fedPage, [nbs.source.url]: nbsList, [NBS_2026]: nbsTable};

// A network that answers from the samples. `changed` replaces answers: a number is a refusal, a function is called.
const FRED = 'https://api.stlouisfed.org/fred/release/dates?';
const fredList = dates => JSON.stringify({release_dates: dates.map(date => ({release_id: 1, date}))});
function network(changed = {}) {
  const asked = [], given = {...answers, [FRED]: fredList([]), ...changed};
  const fetchImpl = async url => {
    asked.push(url);
    const known = given[url] ?? given[FRED + new URL(url).searchParams.get('release_id')] ?? given[url.split('?')[0] + '?'];
    const answer = typeof known === 'function' ? known(url) : known;
    if (typeof answer === 'number') return {ok: false, status: answer, text: async () => ''};
    if (answer === undefined) throw new Error('nobody answers at ' + url);
    return {ok: true, status: 200, text: async () => answer};
  };
  return {asked, fetchImpl};
}
async function build(changed, options = {}) {
  const log = [], {asked, fetchImpl} = network(changed), pauses = [];
  const doc = await buildCalendar({config, existing: handSourced, today: TODAY, now: NOW, key: '', log: line => log.push(line), fetchImpl,
    wait: async ms => { pauses.push(ms); }, ...options});
  return {doc, log, asked, pauses};
}

test('the BLS dates copied by hand equal the second official list, and the clock change moves them in UTC', () => {
  const events = eventsFromBls(bls);
  assert.equal(events.length, 36);
  for (const {name, dates} of Object.values(bls.releases)) {
    const listed = secondList.days[name].map((day, index) => `${secondList.year}-${String(index + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    assert.deepEqual(Object.values(dates), listed, name);
    assert.deepEqual(Object.keys(dates), ['2026-12', ...listed.slice(0, -1).map(date => date.slice(0, 7))], name + ': each release is for the month before');
  }
  const {'us-cpi-2026-12': january, 'us-cpi-2027-03': april, 'us-empsit-2026-12': jobs} = byId(events);
  assert.deepEqual(january, {id: 'us-cpi-2026-12', region: 'US', kind: 'release', name: 'Consumer Price Index, December', date: '2027-01-13', time: '08:30',
    zone: 'America/New_York', utc: '2027-01-13T13:30:00Z', source: 'bls-schedule'});
  assert.equal(april.utc, '2027-04-13T12:30:00Z');
  assert.equal(jobs.name, 'Employment Situation, December');
  assert.match(bls.source.retrievedAt, /^\d{4}-\d{2}-\d{2}$/, 'a copied list says when it was copied');
});

test('BEA’s file becomes dated GDP releases, and every copied title belongs to one of its dates', () => {
  const events = eventsFromBea(beaFile([...GDP_STAMPS, GDP_STAMPS[1]]), bea, TODAY);
  assert.equal(events.length, GDP_STAMPS.length, 'a repeated date counts once');
  assert.deepEqual(events.slice(1).map(e => e.date), Object.keys(bea.names));
  assert.deepEqual(events[1], {id: 'us-gdp-2027-01-28', region: 'US', kind: 'release', name: 'GDP, fourth quarter, advance estimate', date: '2027-01-28', time: '08:30',
    zone: 'America/New_York', utc: '2027-01-28T13:30:00Z', source: 'bea-schedule'});
  assert.deepEqual([events[3].time, events[3].utc], ['08:30', '2027-03-31T12:30:00Z'], 'the same hour in Washington after the clock change');
  const moved = eventsFromBea(beaFile(['2027-02-02T15:00:00+00:00']), bea, TODAY);
  assert.deepEqual([moved[0].name, moved[0].date, moved[0].time], ['GDP', '2027-02-02', '10:00'], 'a date without a copied title is not given one');
  for (const broken of [{}, null, {'Gross Domestic Product': {release_dates: 'soon'}}]) assert.throws(() => eventsFromBea(broken, bea, TODAY), /no dates for Gross/);
  assert.throws(() => eventsFromBea(beaFile(['2026-12-23T13:30:00+00:00', 'soon']), bea, TODAY), /no coming GDP date/);
});

test('the Federal Reserve’s page becomes all-day meetings with its own dates', () => {
  const {events, warnings} = eventsFromFed(fedPage, fomc, TODAY);
  assert.deepEqual(events.map(e => [e.id, e.date, e.endDate, e.name]), [
    ['us-fomc-2026-10', '2026-10-27', '2026-10-28', 'FOMC meeting'],
    ['us-fomc-2026-12', '2026-12-08', '2026-12-09', 'FOMC meeting, with economic projections'],
    ['us-fomc-2027-01', '2027-01-26', '2027-01-27', 'FOMC meeting'],
    ['us-fomc-2027-03', '2027-03-16', '2027-03-17', 'FOMC meeting, with economic projections'],
    ['us-fomc-2027-04', '2027-04-30', '2027-05-01', 'FOMC meeting'],
    ['us-fomc-2027-10', '2027-10-26', '2027-10-27', 'FOMC, Monetary Policy Strategy Meeting'],
  ]);
  assert.ok(events.every(e => e.allDay && e.kind === 'meeting' && e.time === undefined && e.utc === undefined && e.source === 'fed-fomc'));
  assert.deepEqual(warnings, ['2027: unreadable row "August 22 (notation vote)"']);
  assert.throws(() => eventsFromFed('<html><body>maintenance</body></html>', fomc, TODAY), /no coming meeting/);
  assert.throws(() => eventsFromFed(block(2026, meeting('December', '8-9*')), fomc, TODAY), /no coming meeting/);
});

test('the NBS calendar table becomes dated China events, with PPI folded into the CPI morning', () => {
  const {events, warnings} = eventsFromNbs(nbsTable, {year: 2026, source: nbs.source});
  // The February PMI moves to March 4 for the Spring Festival, so March's cell holds two dates; it is reported, never guessed.
  assert.deepEqual(warnings, ['Monthly Report on Purchasing Managers’ Index (PMI): unreadable cell "4/Wed Note5 31/Tue"']);
  const found = byId(events);
  assert.deepEqual(found['cn-cpi-ppi-2026-09'], {id: 'cn-cpi-ppi-2026-09', region: 'CN', kind: 'release', name: 'CPI and PPI, September', date: '2026-10-14', weekday: 'Wed', time: '09:30', zone: 'Asia/Shanghai', utc: '2026-10-14T01:30:00Z', source: 'nbs-calendar'});
  assert.deepEqual(['cn-gdp-2026-q3', 'cn-gdp-2025-q4', 'cn-activity-2026-10', 'cn-pmi-2026-10'].map(id => [found[id].date, found[id].time, found[id].name]), [
    ['2026-10-19', '10:00', 'Q3 GDP and September activity data'],
    ['2026-01-19', '10:00', 'Q4 GDP and December activity data'],
    ['2026-11-16', '10:00', 'October activity data: output, investment, property, retail sales'],
    ['2026-10-31', '09:30', 'Purchasing Managers’ Index, October'],
  ]);
  assert.ok(!events.some(e => e.id.startsWith('cn-ppi-')), 'PPI never stands alone when CPI is released the same morning');
  assert.ok(events.every(e => e.weekday && e.utc && e.source === 'nbs-calendar'));
  assert.deepEqual(eventsFromNbs('<html><body>nothing</body></html>', {year: 2026, source: nbs.source}), {events: [], warnings: []});
});

test('the bureau’s list names each year’s newest calendar, on its own site only', () => {
  assert.deepEqual(nbsCalendars(nbsList, nbs.source.url), {2026: NBS_2026,
    2025: 'https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/202412/t20241231_1958129.html'});
  assert.deepEqual(nbsCalendars('<p>maintenance</p>', nbs.source.url), {});
});

test('a full run publishes every group from its own publisher and says that China’s next year is not listed', async () => {
  const {doc, log, asked} = await build();
  assert.equal(validateCalendar(doc), true);
  assert.deepEqual(ids(doc.events).slice(0, 7), ['us-gdp-2026-12-23', 'cn-pmi-2026-12', 'us-empsit-2026-12', 'us-cpi-2026-12', 'us-ppi-2026-12', 'us-fomc-2027-01', 'us-gdp-2027-01-28']);
  assert.ok(doc.events.every(e => e.date >= '2026-12-23' && e.date <= '2027-05-29'), 'a week back and 150 days ahead');
  assert.deepEqual(doc.notices, ['China’s statistics bureau had listed no 2027 dates by 30 Dec.']);
  assert.deepEqual(doc.held, []);
  assert.deepEqual(Object.entries(doc.sources).map(([id, source]) => [id, source.retrievedAt]),
    [['bls-schedule', bls.source.retrievedAt], ['bea-schedule', TODAY], ['fed-fomc', TODAY], ['nbs-calendar', TODAY]]);
  assert.deepEqual(asked, [bea.data, fomc.source.url, nbs.source.url, NBS_2026], 'without a key FRED is not asked');
  assert.ok(log.includes('FRED: no key, so the BLS dates are not confirmed in this run'));
  assert.equal(doc.generatedAt, '2026-12-30T03:00:00Z');
  const [early, due] = [await build({}, {today: '2026-12-03'}), await build({}, {today: '2026-12-04'})];
  assert.deepEqual([early.doc.notices, due.doc.notices], [[], ['China’s statistics bureau had listed no 2027 dates by 4 Dec.']], 'missed from four weeks before the year begins');
});

test('a source that cannot be read keeps its own entries, and the card says so', async () => {
  const first = (await build()).doc, later = {existing: first, today: '2027-01-04'};
  const cases = [
    [{[bea.data]: 404}, 'bea-schedule', 'The US Bureau of Economic Analysis', 'HTTP 404'],
    [{[bea.data]: '<html>maintenance</html>'}, 'bea-schedule', 'The US Bureau of Economic Analysis', 'not valid JSON'],
    [{[fomc.source.url]: '<html>maintenance</html>'}, 'fed-fomc', 'The Federal Reserve', 'no coming meeting'],
    [{[nbs.source.url]: 403}, 'nbs-calendar', 'China’s statistics bureau', 'HTTP 403'],
    [{[nbs.source.url]: '<html>maintenance</html>'}, 'nbs-calendar', 'China’s statistics bureau', 'its list names no calendar'],
    [{[NBS_2026]: '<html>maintenance</html>'}, 'nbs-calendar', 'China’s statistics bureau', 'no release rows found for 2026'],
  ];
  for (const [changed, source, label, reason] of cases) {
    const {doc, log} = await build(changed, later);
    assert.deepEqual(doc.events.filter(e => e.source === source), first.events.filter(e => e.source === source && e.date >= '2026-12-28'), source);
    assert.equal(doc.sources[source].retrievedAt, TODAY, 'the date of the last good reading stays');
    assert.ok(doc.notices.includes(`${label} could not be read on 4 Jan. Its dates are from 30 Dec.`), doc.notices.join(' | '));
    assert.ok(log.some(line => line.startsWith(`${label}: could not be read (`) && line.includes(reason)), log.join(' | '));
    for (const other of ['bls-schedule', 'bea-schedule', 'fed-fomc'].filter(id => id !== source)) assert.ok(doc.events.some(e => e.source === other), other);
  }
  const never = (await build({[bea.data]: 404}, {existing: null})).doc;
  assert.ok(never.notices.includes('The US Bureau of Economic Analysis could not be read on 30 Dec. Its dates are missing.'));
  assert.equal(never.sources['bea-schedule'].retrievedAt, undefined);
  assert.equal(validateCalendar(never), true);
});

test('a passing fault gets a second try after a pause, a refusal does not', async () => {
  let calls = 0;
  const shaky = await build({[bea.data]: () => (++calls === 1 ? 503 : answers[bea.data])});
  assert.deepEqual([shaky.pauses, shaky.asked.filter(url => url === bea.data).length, shaky.doc.notices.length], [[20000], 2, 1]);
  assert.ok(shaky.doc.events.some(e => e.source === 'bea-schedule'));
  const refused = await build({[bea.data]: 404});
  assert.deepEqual([refused.pauses, refused.asked.filter(url => url === bea.data).length], [[], 1]);
  const down = await build({[bea.data]: 500});
  assert.deepEqual([down.pauses, down.asked.filter(url => url === bea.data).length], [[20000], 2]);
});

test('FRED’s list puts a date in doubt when it passes over it or names another shortly before', () => {
  const ours = ['2026-12-10', '2027-01-13', '2027-02-11', '2027-03-10'];
  const cases = [
    [[], []],
    [['2027-01-13'], []],
    [['2027-01-13', '2027-02-11', '2027-03-10', '2027-04-13'], []],
    [['2027-01-13', '2027-02-18'], ['2027-02-11', '2027-03-10']],
    [['2027-01-13', '2027-02-18', '2027-03-10'], ['2027-02-11']],
    [['2027-01-13', '2027-02-09'], ['2027-02-11']],
    [['2027-01-13', '2027-01-20', '2027-02-11'], []],
    [['2027-01-15'], ['2027-01-13']],
  ];
  for (const [listed, doubted] of cases) assert.deepEqual(unconfirmed(ours, listed, TODAY), doubted, listed.join(' '));
});

test('a BLS date that FRED does not confirm is left out and named, and nothing of FRED’s answer is kept', async () => {
  const KEY = 'secret-key-value-1234567890', copied = slug => Object.values(bls.releases[slug].dates).slice(0, 4);
  const good = {[FRED + 10]: fredList(copied('cpi')), [FRED + 46]: fredList(copied('ppi')), [FRED + 50]: fredList(copied('empsit'))};
  const agreed = await build(good, {key: KEY});
  assert.deepEqual([agreed.doc.held, agreed.doc.notices.length], [[], 1]);
  assert.ok(agreed.log.includes('FRED: Consumer Price Index: nothing against our dates up to 2027-04-13'), agreed.log.join(' | '));
  const requests = agreed.asked.filter(url => url.startsWith(FRED)).map(url => new URL(url).searchParams);
  assert.deepEqual(requests.map(query => query.get('release_id')), ['10', '46', '50']);
  assert.ok(requests.every(query => query.get('realtime_start') === TODAY && query.get('realtime_end') === '2027-05-29' && query.get('api_key') === KEY
    && query.get('include_release_dates_with_no_data') === 'true'));

  const [january, , ...rest] = copied('cpi');
  const {doc, log} = await build({...good, [FRED + 10]: fredList([january, '2027-02-18', ...rest])}, {key: KEY});
  assert.deepEqual(doc.held, ['Consumer Price Index, January']);
  assert.ok(doc.notices.includes('Left out until its date is checked: Consumer Price Index, January.'), doc.notices.join(' | '));
  assert.ok(!ids(doc.events).includes('us-cpi-2027-01') && ids(doc.events).includes('us-cpi-2027-02'));
  assert.ok(!JSON.stringify(doc).includes('2027-02-18') && !/fred/i.test(JSON.stringify(doc)), 'FRED’s own date is not stored or shown');
  assert.ok(log.includes('FRED: Consumer Price Index: does not confirm 2027-02-11'));

  const many = await build({...good, [FRED + 10]: fredList(['2027-12-31'])}, {key: KEY});
  assert.deepEqual([many.doc.held.length, many.doc.notices.at(-1)], [5, 'The US Bureau of Labor Statistics: 5 releases are left out until their dates are checked.']);
});

test('FRED’s silence changes nothing, and the key stays out of every message', async () => {
  const KEY = 'secret-key-value-1234567890';
  const refusal = {ok: false, status: 400, text: async () => JSON.stringify({error_code: 400, error_message: 'Bad Request. The value for variable api_key ' + KEY + ' is not registered.'})};
  const faults = {
    refused: async () => refusal,
    unreachable: async url => { throw new Error('no route to ' + url); },
    strange: async () => ({ok: true, status: 200, text: async () => '{"releases": []}'}),
  };
  const expected = {refused: 'HTTP 400, Bad Request.', unreachable: 'no route to', strange: 'no release_dates in the answer'};
  const plain = (await build()).doc;
  for (const [name, answer] of Object.entries(faults)) {
    const {fetchImpl} = network();
    const {doc, log} = await build({}, {key: KEY, fetchImpl: async url => (url.startsWith(FRED) ? answer(url) : fetchImpl(url))});
    assert.deepEqual(doc, plain, name);
    assert.equal(log.filter(line => line.includes('could not be asked') && line.includes(expected[name])).length, 3, log.join(' | '));
    assert.ok(log.every(line => !line.includes(KEY)), name);
  }
});

test('assembly keeps a group only under its own source, and an empty calendar says why', () => {
  const old = new Set(handSourced.events.map(e => e.source)), today = '2026-10-14';
  assert.ok(old.has('bls-cpi') && old.has('bea-schedule'), 'the sample holds entries of a source that is no longer used');
  const doc = assemble({existing: handSourced, fresh: {bls: eventsFromBls(bls)}, today, config, now: NOW});
  assert.deepEqual([...new Set(doc.events.map(e => e.source))].sort((a, b) => a.localeCompare(b)), ['bea-schedule', 'bls-schedule', 'fed-fomc', 'nbs-calendar']);
  assert.deepEqual(ids(doc.events.filter(e => e.source === 'nbs-calendar')), ids(handSourced.events.filter(e => e.source === 'nbs-calendar')));
  assert.deepEqual(Object.keys(doc.sources), ['bls-schedule', 'bea-schedule', 'fed-fomc', 'nbs-calendar']);
  const empty = assemble({existing: null, fresh: {}, today, config, now: NOW});
  assert.deepEqual([empty.events, empty.notices.length], [[], 4]);
  assert.equal(validateCalendar(empty), true);
});

test('the job turns red only when someone has to look', async () => {
  const {doc} = await build(), rested = (changes = {}) => ({...structuredClone(doc), ...changes});
  const day = (date, changes) => needsAttention(rested(changes), config, date);
  assert.ok(doc.events.some(e => e.name === 'GDP' && e.date === '2026-12-23'), 'a date that has passed needs no title any more');
  assert.deepEqual(day('2026-12-30'), []);
  assert.deepEqual(day('2027-01-06'), [], 'one missed week is not an alarm');
  assert.deepEqual(day('2027-01-13'), ['The US Bureau of Economic Analysis was last read on 2026-12-30.', 'The Federal Reserve was last read on 2026-12-30.',
    'China’s statistics bureau was last read on 2026-12-30.']);
  assert.deepEqual(day('2026-12-30', {held: ['Producer Price Index, March']}), ['FRED does not confirm the date of this release: Producer Price Index, March.']);
  const {nbsless, neverRead} = {nbsless: doc.events.filter(e => e.source !== 'nbs-calendar'), neverRead: {...doc.sources, 'bea-schedule': {name: 'x', url: 'https://x'}}};
  assert.deepEqual(day('2026-12-30', {sources: neverRead}), ['The US Bureau of Economic Analysis was last read never.']);
  const fresh = date => ({events: nbsless, sources: Object.fromEntries(Object.entries(doc.sources).map(([id, source]) => [id, {...source, retrievedAt: date}]))});
  assert.deepEqual(day('2027-01-11', fresh('2027-01-11')), [], 'its new calendar may still be on the way');
  assert.deepEqual(day('2027-01-18', fresh('2027-01-18')), ['China’s statistics bureau has no date in the next five weeks.']);
  assert.deepEqual(day('2027-10-18', fresh('2027-10-18')).filter(reason => reason.startsWith('The copied dates')), []);
  assert.deepEqual(day('2027-10-25', fresh('2027-10-25')).filter(reason => reason.startsWith('The copied dates')),
    ['The copied dates of the Employment Situation end on 2027-12-03: copy the next year\'s from https://www.bls.gov/schedule/2027/home.htm.']);
  const untitled = doc.events.map(e => (e.id === 'us-gdp-2027-01-28' ? {...e, name: 'GDP'} : e));
  assert.deepEqual(day('2026-12-30', {events: untitled}), ['The US Bureau of Economic Analysis has a GDP date without a copied title, 2027-01-28: see https://www.bea.gov/news/schedule.']);
});

test('the job publishes what it could read before it turns red', () => {
  const steps = readFileSync('.github/workflows/calendar-refresh.yml', 'utf8').split('- name: ').slice(1);
  const at = words => steps.findIndex(step => step.includes(words));
  const order = [at('build-calendar.mjs --write'), at('node --test tests/calendar.test.mjs tests/calendar-build.test.mjs'), at('git push'), at('build-calendar.mjs --check')];
  assert.deepEqual(order, [0, 1, 2, 3]);
  assert.deepEqual(steps.filter(step => step.includes('FRED_API_KEY')).length, 1, 'only the step that asks FRED holds its key');
});

test('a malformed document is refused', async () => {
  const {doc} = await build();
  const broken = change => { const copy = structuredClone(doc); change(copy); return () => validateCalendar(copy); };
  assert.throws(broken(d => { d.events[0].utc = '2000-01-01T00:00:00Z'; }), /time or utc/);
  assert.throws(broken(d => { d.events.push({...d.events.at(-1)}); }), /duplicate id/);
  assert.throws(broken(d => { d.events.reverse(); }), /out of order/);
  assert.throws(broken(d => { d.events[0].weekday = 'Sun'; }), /weekday/);
  assert.throws(broken(d => { d.events[0].source = 'fred-releases'; }), /date, zone or source/);
  assert.throws(broken(d => { d.notices = [' ']; }), /notices/);
  assert.throws(broken(d => { delete d.notices; }), /notices/);
  assert.throws(broken(d => { d.sources['fed-fomc'].url = 'http://example.org'; }), /source fed-fomc is incomplete/);
});
