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
// The bureau's table for 2027, dated 29 December 2026: the four rows the calendar reads and the note on February's survey, word for word.
const NBS_2027 = 'https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/202612/t20261229_1966201.html';
const nbsListOf2027 = '<li><a href="./202612/t20261229_1966201.html">1.Regular Press Release Calendar of NBS in 2027</a></li>\n' + nbsList;
const [ACTIVITY, PMI, CPI, PPI] = ['National Economic Performance', 'Monthly Report on Purchasing Managers’ Index (PMI)',
  'Monthly Report on Consumer Price Index (CPI)', 'Monthly Report on Industrial Producer Price Index (PPI)'];
const LATE_SURVEY = 'The monthly report on the Purchasing Managers’ Index for February will be released on March 1.';
const PRICES = '9/Sat 16/Tue 10/Wed 9/Fri 12/Wed 9/Wed 9/Fri 9/Mon 9/Thu 14/Thu 10/Wed 9/Thu'.split(' ');
const DATES_2027 = {
  [ACTIVITY]: '18/Mon …… 16/Tue 16/Fri 18/Tue 15/Tue 15/Thu 16/Mon 16/Thu 20/Wed 15/Mon 15/Wed'.split(' '),
  [PMI]: ['31/Sun', '……', '<p><span>1/Mon</span><span>Note5</span><br /><span>31/Wed</span></p>',
    ...'30/Fri 31/Mon 30/Wed 31/Sat 31/Tue 30/Thu 31/Sun 30/Tue 31/Fri'.split(' ')],
  [CPI]: PRICES, [PPI]: PRICES,
};
const row = cells => '<tr>' + cells.map(cell => `<td><p>${cell}</p></td>`).join('') + '</tr>\n';
// `changed` replaces single cells, {[PMI]: {3: '1/Mon'}} for March, `times` the hours of a row, and `note` the note.
function table2027({changed = {}, times = {}, note = LATE_SURVEY, names = {}} = {}) {
  const rows = Object.entries(DATES_2027).map(([name, dates], i) => {
    const cells = dates.map((cell, index) => changed[name]?.[index + 1] ?? cell);
    const hours = times[name] ?? cells.filter(cell => cell !== '……').map(() => (name === ACTIVITY ? '10:00' : '9:30'));
    return row([i + 1, names[name] ?? name, ...cells, '']) + row([...hours, '']);
  });
  return `<table>${row(['No.', 'Content', 'Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.', ''])}${rows.join('')}</table>`
    + `<p>Notes: 1. The release dates are preliminary and subject to adjustment. 5. ${note} 6. In principle, the ten-day reports appear at 9:30.</p>`;
}
const read2027 = options => eventsFromNbs(table2027(options), {year: 2027, source: nbs.source});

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
  const {events, warnings, unread} = eventsFromNbs(nbsTable, {year: 2026, source: nbs.source});
  assert.deepEqual([events.length, warnings, unread], [35, [], []], 'eleven activity dates, twelve surveys, twelve mornings of prices');
  const found = byId(events);
  assert.deepEqual(found['cn-cpi-ppi-2026-09'], {id: 'cn-cpi-ppi-2026-09', region: 'CN', kind: 'release', name: 'CPI and PPI, September', date: '2026-10-14', weekday: 'Wed', time: '09:30', zone: 'Asia/Shanghai', utc: '2026-10-14T01:30:00Z', source: 'nbs-calendar'});
  assert.deepEqual(['cn-gdp-2026-q3', 'cn-gdp-2025-q4', 'cn-activity-2026-10', 'cn-pmi-2026-10', 'cn-pmi-2026-02', 'cn-pmi-2026-03'].map(id => [found[id].date, found[id].time, found[id].name]), [
    ['2026-10-19', '10:00', 'Q3 GDP and September activity data'],
    ['2026-01-19', '10:00', 'Q4 GDP and December activity data'],
    ['2026-11-16', '10:00', 'October activity data: output, investment, property, retail sales'],
    ['2026-10-31', '09:30', 'Purchasing Managers’ Index, October'],
    // The Spring Festival moved February's survey into March's cell: "4/Wed Note5 31/Tue".
    ['2026-03-04', '09:30', 'Purchasing Managers’ Index, February'],
    ['2026-03-31', '09:30', 'Purchasing Managers’ Index, March'],
  ]);
  assert.ok(!events.some(e => e.id.startsWith('cn-ppi-')), 'PPI never stands alone when CPI is released the same morning');
  assert.ok(events.every(e => e.weekday && e.utc && e.source === 'nbs-calendar'));
  assert.deepEqual(eventsFromNbs('<html><body>nothing</body></html>', {year: 2026, source: nbs.source}).events, []);
});

test('China’s 2027 table is read whole, with February’s survey on 1 March and March’s on the 31st', () => {
  const {events, warnings, unread} = read2027();
  assert.deepEqual([warnings, unread], [[], []]);
  assert.deepEqual(events.map(e => [e.id, e.utc]).sort(([, a], [, b]) => a.localeCompare(b)), [
    ['cn-cpi-ppi-2026-12', '2027-01-09T01:30:00Z'], ['cn-gdp-2026-q4', '2027-01-18T02:00:00Z'], ['cn-pmi-2027-01', '2027-01-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-01', '2027-02-16T01:30:00Z'],
    ['cn-pmi-2027-02', '2027-03-01T01:30:00Z'], ['cn-cpi-ppi-2027-02', '2027-03-10T01:30:00Z'], ['cn-activity-2027-02', '2027-03-16T02:00:00Z'], ['cn-pmi-2027-03', '2027-03-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-03', '2027-04-09T01:30:00Z'], ['cn-gdp-2027-q1', '2027-04-16T02:00:00Z'], ['cn-pmi-2027-04', '2027-04-30T01:30:00Z'],
    ['cn-cpi-ppi-2027-04', '2027-05-12T01:30:00Z'], ['cn-activity-2027-04', '2027-05-18T02:00:00Z'], ['cn-pmi-2027-05', '2027-05-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-05', '2027-06-09T01:30:00Z'], ['cn-activity-2027-05', '2027-06-15T02:00:00Z'], ['cn-pmi-2027-06', '2027-06-30T01:30:00Z'],
    ['cn-cpi-ppi-2027-06', '2027-07-09T01:30:00Z'], ['cn-gdp-2027-q2', '2027-07-15T02:00:00Z'], ['cn-pmi-2027-07', '2027-07-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-07', '2027-08-09T01:30:00Z'], ['cn-activity-2027-07', '2027-08-16T02:00:00Z'], ['cn-pmi-2027-08', '2027-08-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-08', '2027-09-09T01:30:00Z'], ['cn-activity-2027-08', '2027-09-16T02:00:00Z'], ['cn-pmi-2027-09', '2027-09-30T01:30:00Z'],
    ['cn-cpi-ppi-2027-09', '2027-10-14T01:30:00Z'], ['cn-gdp-2027-q3', '2027-10-20T02:00:00Z'], ['cn-pmi-2027-10', '2027-10-31T01:30:00Z'],
    ['cn-cpi-ppi-2027-10', '2027-11-10T01:30:00Z'], ['cn-activity-2027-10', '2027-11-15T02:00:00Z'], ['cn-pmi-2027-11', '2027-11-30T01:30:00Z'],
    ['cn-cpi-ppi-2027-11', '2027-12-09T01:30:00Z'], ['cn-activity-2027-11', '2027-12-15T02:00:00Z'], ['cn-pmi-2027-12', '2027-12-31T01:30:00Z'],
  ]);
  const found = byId(events);
  assert.deepEqual(found['cn-pmi-2027-02'], {id: 'cn-pmi-2027-02', region: 'CN', kind: 'release', name: 'Purchasing Managers’ Index, February', date: '2027-03-01',
    weekday: 'Mon', time: '09:30', zone: 'Asia/Shanghai', utc: '2027-03-01T01:30:00Z', source: 'nbs-calendar'});
  assert.deepEqual([found['cn-pmi-2027-03'].name, found['cn-pmi-2027-03'].date, found['cn-pmi-2027-03'].weekday], ['Purchasing Managers’ Index, March', '2027-03-31', 'Wed']);
  assert.equal(found['cn-activity-2027-02'].name, 'January and February activity data: output, investment, property, retail sales', 'none comes out in February');
});

test('a date in the bureau’s table that cannot be read is listed, and the good ones beside it stay', () => {
  const march = (cell, more = {}) => ({changed: {[PMI]: {3: cell}}, ...more});
  const SURVEY = {1: 'January', 2: 'February', 3: 'March', 4: 'April'}, survey = month => ({name: `Purchasing Managers’ Index, ${SURVEY[month]}`, due: `2027-0${month}`});
  const twelve = [...Array(12)].map((_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
  // What is changed, then the dates that February's and March's surveys keep, and what is listed as unread.
  const cases = [
    ['the second date', march('1/Mon Note5 3l/Wed'), '2027-03-01', undefined, [survey(3)]],
    ['the first date', march('l/Mon Note5 31/Wed'), undefined, '2027-03-31', [survey(2)]],
    ['the weekday of the first', march('1/Tue Note5 31/Wed'), undefined, '2027-03-31', [survey(2)]],
    ['the first is missing', march('31/Wed'), undefined, '2027-03-31', [survey(2)]],
    ['the second is missing', march('1/Mon Note5'), '2027-03-01', undefined, [survey(3)]],
    ['a third date', march('1/Mon Note5 30/Tue 31/Wed'), '2027-03-01', undefined, [survey(3)]],
    ['no note', march('1/Mon Note5 31/Wed', {note: ''}), undefined, undefined, [survey(2), survey(3)]],
    ['no note and no mark', march('1/Mon 31/Wed', {note: ''}), undefined, undefined, [survey(2), survey(3)]],
    ['a note about another day', march('1/Mon Note5 31/Wed', {note: LATE_SURVEY.replace('March 1.', 'March 2.')}), undefined, undefined, [survey(2), survey(3)]],
    ['a note about another report', march('1/Mon Note5 31/Wed', {note: LATE_SURVEY.replace('the Purchasing Managers’ Index', 'energy')}), undefined, undefined, [survey(2), survey(3)]],
    ['a note that skips a month', march('1/Mon Note5 31/Wed', {note: LATE_SURVEY.replace('February', 'January')}), undefined, undefined, [survey(2), survey(3)]],
    ['a remark nobody knows', march('1/Mon Note5 31/Wed postponed'), undefined, undefined, [survey(2), survey(3)]],
    ['a mark without a note, elsewhere', {changed: {[PMI]: {4: '30/Fri Note9'}}}, '2027-03-01', '2027-03-31', [survey(4)]],
    ['a day that April does not have', {changed: {[PMI]: {4: '31/Sat'}}}, '2027-03-01', '2027-03-31', [survey(4)]],
    ['an hour', {times: {[PMI]: ['9:30', '9.30', ...Array(9).fill('9:30')]}}, undefined, undefined, [survey(2), survey(3)]],
    ['two dates in the month without activity data', {changed: {[ACTIVITY]: {2: '15/Mon 16/Tue'}}}, '2027-03-01', '2027-03-31',
      [{name: 'January activity data: output, investment, property, retail sales', due: '2027-02'}]],
    // Not a fault: the first of another month, and the words of the 2025 table.
    ['a survey on the first of May', {changed: {[PMI]: {5: '1/Sat'}}}, '2027-03-01', '2027-03-31', []],
    ['the note of 2025', {note: "The monthly report on Purchasing Managers' Index (PMI) for February will be released on March 1."}, '2027-03-01', '2027-03-31', []],
    ['the names of 2025', {names: {[PMI]: "Monthly Report on Purchasing Managers' Index (PMI)", [PPI]: 'Monthly Report on Producer Price Index in the Industrial Sector'}}, '2027-03-01', '2027-03-31', []],
  ];
  for (const [what, options, february, own, listed] of cases) {
    const {events, warnings, unread} = read2027(options), found = byId(events);
    assert.deepEqual([found['cn-pmi-2027-02']?.date, found['cn-pmi-2027-03']?.date], [february, own], what);
    assert.deepEqual(unread, listed, what);
    assert.equal(events.length + unread.filter(u => !u.name.startsWith('January activity')).length, 35, what + ': every release is either dated or listed');
    assert.deepEqual(unread.filter(({name}) => !warnings.some(line => line.endsWith(' dates for ' + name))), [], what + ' leaves a line in the log');
  }
  const hours = read2027({times: {[PMI]: Array(10).fill('9:30')}});
  assert.deepEqual([hours.events.filter(e => e.id.startsWith('cn-pmi')), hours.unread.map(u => u.due)], [[], twelve], 'with an hour too few, nobody knows whose is missing');
  const renamed = read2027({names: {[PMI]: 'Monthly Survey of Managers'}});
  assert.deepEqual([renamed.unread.map(u => u.due), renamed.warnings.slice(0, 2)],
    [twelve, ['no row matches /Purchasing Managers/', 'no dates for Purchasing Managers’ Index, January']], 'a row that is gone is not forgotten');
});

test('the two price indexes share a line only when the table gives them one morning', () => {
  const names = options => { const {events, unread} = read2027(options); return [events.filter(e => /PI, (December|January)$/.test(e.name)).map(e => [e.name, e.date]), unread.map(u => u.name)]; };
  assert.deepEqual(names(), [[['CPI and PPI, December', '2027-01-09'], ['CPI and PPI, January', '2027-02-16']], []]);
  assert.deepEqual(names({changed: {[PPI]: {1: '11/Mon'}}}), [[['CPI, December', '2027-01-09'], ['CPI and PPI, January', '2027-02-16'], ['PPI, December', '2027-01-11']], []]);
  assert.deepEqual(names({changed: {[PPI]: {1: '9/Sun'}}}), [[['CPI, December', '2027-01-09'], ['CPI and PPI, January', '2027-02-16']], ['PPI, December']]);
  assert.deepEqual(names({changed: {[CPI]: {1: '9/Sat 11/Mon'}}}), [[['CPI and PPI, January', '2027-02-16'], ['PPI, December', '2027-01-09']], ['CPI, December']], 'two dates and no word on which is right');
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
  assert.deepEqual(doc.notices, ['On 30 Dec we found no 2027 dates from China’s statistics bureau.'], 'what we found, and not when the bureau published');
  assert.deepEqual(doc.held, []);
  assert.deepEqual(Object.entries(doc.sources).map(([id, source]) => [id, source.retrievedAt]),
    [['bls-schedule', bls.source.retrievedAt], ['bea-schedule', TODAY], ['fed-fomc', TODAY], ['nbs-calendar', TODAY]]);
  assert.deepEqual(asked, [bea.data, fomc.source.url, nbs.source.url, NBS_2026], 'without a key FRED is not asked');
  assert.ok(log.includes('FRED: no key, so the BLS dates are not confirmed in this run'));
  assert.equal(doc.generatedAt, '2026-12-30T03:00:00Z');
  const [early, due] = [await build({}, {today: '2026-12-03'}), await build({}, {today: '2026-12-04'})];
  assert.deepEqual([early.doc.notices, due.doc.notices], [[], ['On 4 Dec we found no 2027 dates from China’s statistics bureau.']], 'missed from four weeks before the year begins');
});

test('with China’s 2027 table the card lists January’s dates and has nothing left to say', async () => {
  const {doc, log} = await build({[nbs.source.url]: nbsListOf2027, [NBS_2027]: table2027()});
  assert.equal(validateCalendar(doc), true);
  assert.deepEqual([doc.notices, doc.unread], [[], []]);
  assert.deepEqual(doc.events.filter(e => e.region === 'CN').map(e => [e.id, e.date, e.time]), [
    ['cn-pmi-2026-12', '2026-12-31', '09:30'], ['cn-cpi-ppi-2026-12', '2027-01-09', '09:30'], ['cn-gdp-2026-q4', '2027-01-18', '10:00'], ['cn-pmi-2027-01', '2027-01-31', '09:30'],
    ['cn-cpi-ppi-2027-01', '2027-02-16', '09:30'], ['cn-pmi-2027-02', '2027-03-01', '09:30'], ['cn-cpi-ppi-2027-02', '2027-03-10', '09:30'], ['cn-activity-2027-02', '2027-03-16', '10:00'],
    ['cn-pmi-2027-03', '2027-03-31', '09:30'], ['cn-cpi-ppi-2027-03', '2027-04-09', '09:30'], ['cn-gdp-2027-q1', '2027-04-16', '10:00'], ['cn-pmi-2027-04', '2027-04-30', '09:30'],
    ['cn-cpi-ppi-2027-04', '2027-05-12', '09:30'], ['cn-activity-2027-04', '2027-05-18', '10:00'],
  ]);
  assert.ok(log.includes('China’s statistics bureau: 70 dates'), log.join(' | '));
  assert.deepEqual(needsAttention(doc, config, TODAY), []);
});

test('a date that is missing from China’s table is named on the card until it is read, and the job turns red', async () => {
  const broken = {[nbs.source.url]: nbsListOf2027, [NBS_2027]: table2027({changed: {[PMI]: {3: '1/Mon Note5 3l/Wed'}}})};
  const {doc, log} = await build(broken), said = 'Left out until its date is checked: China’s Purchasing Managers’ Index, March.';
  assert.deepEqual([doc.notices, doc.unread], [[said], [{name: 'Purchasing Managers’ Index, March', due: '2027-03'}]]);
  assert.ok(ids(doc.events).includes('cn-pmi-2027-02') && !ids(doc.events).includes('cn-pmi-2027-03'));
  assert.ok(log.some(line => line.includes('unreadable date "3l/Wed" in March')), log.join(' | '));
  assert.deepEqual(needsAttention(doc, config, TODAY), ['The table of China’s statistics bureau has no readable date for this release: Purchasing Managers’ Index, March.']);
  const later = {existing: doc, today: '2027-01-04'};
  assert.deepEqual((await build({...broken, [nbs.source.url]: 503}, later)).doc.notices, ['China’s statistics bureau could not be read on 4 Jan. Its dates are from 30 Dec.', said], 'a later failure does not hide it');
  assert.deepEqual((await build({...broken, [NBS_2027]: table2027()}, later)).doc.notices, []);
  const far = await build({...broken, [NBS_2027]: table2027({changed: {[PMI]: {12: '3l/Fri'}}})});
  assert.deepEqual([far.doc.notices, far.doc.unread, needsAttention(far.doc, config, TODAY)], [[], [], []], 'December 2027 is not on the card yet');
  const past = await build({...broken, [NBS_2027]: table2027({changed: {[PMI]: {1: '3l/Sun'}}})}, {today: '2027-02-08', existing: doc});
  assert.deepEqual(past.doc.unread, [], 'and January is over');
  const renamed = await build({...broken, [NBS_2027]: table2027({names: {[PMI]: 'Monthly Survey of Managers'}})});
  assert.deepEqual(renamed.doc.notices, ['China’s statistics bureau: 5 releases are left out until their dates are checked.']);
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
  assert.throws(broken(d => { d.unread = [{name: 'Purchasing Managers’ Index, March'}]; }), /unread/);
  assert.throws(broken(d => { delete d.unread; }), /unread/);
  assert.throws(broken(d => { d.sources['fed-fomc'].url = 'http://example.org'; }), /source fed-fomc is incomplete/);
});
