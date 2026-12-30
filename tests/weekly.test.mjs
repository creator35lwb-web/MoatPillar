import test from 'node:test';
import assert from 'node:assert/strict';
import {lastBrief, publishers, refused} from './helpers/publishers.mjs';
import {runWorkflow} from './helpers/workflow.mjs';

// The Weekly (W80): the week's official releases, the AI's calls as long as a week has any, and what the calendar has for
// the next seven days. This one is of Sunday, 3 January 2027, 08:00 in Malaysia, for the days from 27 December to 2 January.
const NOW = Date.parse('2027-01-03T00:00:30Z');
const LONG_AGO = Date.parse('2026-12-01T13:00:00Z'), US_BRIEF = '2027-01-02T13:01:00.000Z', CN_BRIEF = '2027-01-01T08:31:00.000Z';
const file = (generatedAt, shown, {status = 'quiet', since = LONG_AGO} = {}) => {
  const brief = lastBrief(NOW, {since, shown});
  return {...brief, generatedAt, officialReleases: {...brief.officialReleases, status}};
};
const US_WEEK = {
  'GDP|3rd Quarter 2026, third estimate': '2026-12-23T13:31:00.000Z', 'Trade in goods, advance figure|November 2026': '2026-12-30T13:01:00.000Z',
  'Fed meeting minutes|monetary20261230a': '2026-12-31T13:01:00.000Z', 'Durable goods orders|November 2026': '2026-12-26T16:30:00.000Z', 'Retail sales|November 2026': null,
};
const CN_WEEK = {'Factory survey (PMI)|December 2026': '2026-12-31T08:31:00.000Z', 'Industrial profits|January–November 2026': '2026-12-28T08:31:00.000Z'};
const event = (name, date, utc, region = 'US') => ({name, date, region, ...(utc ? {utc} : {})});
const CALENDAR = {generatedAt: '2026-12-30T01:29:44Z', notices: ['China’s statistics bureau had listed no 2027 dates by 30 Dec.'], events: [
  event('Purchasing Managers’ Index, December', '2026-12-31', '2026-12-31T01:30:00Z', 'CN'), event('Employment Situation, December', '2027-01-08', '2027-01-08T13:30:00Z'),
  event('FOMC minutes', '2027-01-06'), event('Consumer prices, December', '2027-01-09', '2027-01-09T01:30:00Z', 'CN'), event('Consumer Price Index, December', '2027-01-13', '2027-01-13T13:30:00Z'),
]};
const call = (date, sentiment, result, scoredDate) => ({date, sentiment, phase: 'beta', priorDate: date, result, scoredDate, actualChange: '-7.77%'});
const recordOf = calls => ({mpLedger: {US: calls, CN: []}, mpTrackRecord: {US: calls.filter(({result}) => result), CN: []}});
const CALLS = [call('2026-12-23', 'Bullish', 'miss', '2026-12-24'), call('2026-12-28', 'Bearish', 'hit', '2026-12-29'), call('2026-12-29', 'Neutral', 'flat', '2026-12-30'), call('2026-12-30', 'Cautiously Bearish')];

async function weekly({us = file(US_BRIEF, US_WEEK), cn = file(CN_BRIEF, CN_WEEK), calendar = CALENDAR, state = {}, now = NOW} = {}) {
  const respond = publishers('weekly', now, {lastUs: us, lastCn: cn, calendar}), before = JSON.stringify(state);
  const run = await runWorkflow('Weekly Report Trigger', {respond, now, state});
  assert.deepEqual([run.sent.length, run.published.length, respond.unknown], [1, 0, []]);
  assert.equal(JSON.stringify(state), before, 'the record is read and never written');
  assert.doesNotMatch(run.sent[0].text, /undefined|NaN|null|\[object|Invalid Date|7\.77/);
  return {...run, text: run.sent[0].text, buttons: run.sent[0].buttons};
}
const part = (text, title) => text.split('\n\n').find(block => block.includes('<b>' + title + '</b>')).split('\n').slice(1);

test('the Weekly, word for word, from three files of our own and the stored record', async () => {
  const {text, asked, buttons} = await weekly({state: recordOf(CALLS)});
  assert.equal(text, `📅 <b>MoatPillar Weekly</b> · Dec 27 to Jan 2 · <i>Beta</i>

🇺🇸 <b>US</b>
Released: Durable goods orders (November 2026) · Trade in goods, advance figure (November 2026) · Fed meeting minutes
The AI's calls: Mon Dec 28 Bearish ✅ · Tue Dec 29 Neutral ⚪ too flat to judge · Wed Dec 30 Cautiously Bearish (not judged)
🎯 1 of 2 calls right, 1 more too flat to judge, up to Dec 30. The AI's daily call rests until we may use a yardstick for it.

🇨🇳 <b>China</b>
Released: Industrial profits (January–November 2026) · Factory survey (PMI) (December 2026)

🗓️ <b>Coming up</b> · <i>days in Malaysia</i>
Wed Jan 6: FOMC minutes (US)
Fri Jan 8: Employment Situation, December (US)
Sat Jan 9: Consumer prices, December (China)
<i>China’s statistics bureau had listed no 2027 dates by 30 Dec.</i>

📖 Each release with its link, and every daily brief: <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a>
<i>Information only, not financial advice.</i>`);
  assert.deepEqual(asked, ['latest-us.json', 'latest-cn.json', 'calendar.json'].map(name => 'https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/' + name));
  assert.equal(buttons.length, 3);
});

test('the week is seven days of Malaysia\'s calendar', async () => {
  // A brief of 23:59 UTC on Saturday is of Sunday in Malaysia, which the next Weekly covers.
  const at = time => file(US_BRIEF, {'Durable goods orders|November 2026': time});
  for (const [time, listed] of [['2026-12-26T15:59:59.000Z', false], ['2026-12-26T16:00:00.000Z', true], ['2027-01-02T15:59:59.000Z', true], ['2027-01-02T16:00:00.000Z', false]]) {
    assert.deepEqual(part((await weekly({us: at(time)})).text, 'US'), [listed ? 'Released: Durable goods orders (November 2026)' : 'None of the releases we follow came out.'], time);
  }
  // An American evening is the next morning in Malaysia, and an event of a week ahead is the next Weekly's.
  const calendar = {...CALENDAR, notices: [], events: [event('Late', '2027-01-04', '2027-01-04T21:00:00Z'), event('Last day', '2027-01-09', '2027-01-09T15:59:00Z'), event('Too late', '2027-01-09', '2027-01-09T16:00:00Z'),
    event('First day', '2027-01-02', '2027-01-02T16:00:00Z'), event('Past', '2027-01-02', '2027-01-02T15:59:00Z')]};
  assert.deepEqual(part((await weekly({calendar})).text, 'Coming up'), ['Sun Jan 3: First day (US)', 'Tue Jan 5: Late (US)', 'Sat Jan 9: Last day (US)']);
});

test('what the list of releases cannot know is said below it', async () => {
  const NONE = 'None of the releases we follow came out.', us = async (...options) => part((await weekly({us: file(...options)})).text, 'US');
  assert.deepEqual(await us(US_BRIEF, {}), [NONE]);
  assert.deepEqual(await us(US_BRIEF, {}, {since: Date.parse('2026-12-31T13:00:00Z')}), [NONE, '<i>The list began on Dec 31.</i>']);
  assert.deepEqual(await us('2026-12-31T13:01:00.000Z', {}), [NONE, '<i>The last brief is of Dec 31: a later release is missing here.</i>']);
  for (const status of ['partial', 'failed']) assert.deepEqual(await us(US_BRIEF, {}, {status}), [NONE, '<i>The last brief could not read every publisher: a release may be missing here.</i>']);
  // China's last brief of the week is Friday's, and that is no gap.
  assert.deepEqual(part((await weekly({cn: file(CN_BRIEF, {})})).text, 'China'), [NONE]);
  // Without a list of this week nothing is claimed: no file, one of last week, one from before the list, a damaged one.
  const damaged = [refused, '', 'not JSON', 'null', [], {}, {generatedAt: US_BRIEF}, {generatedAt: US_BRIEF, officialReleases: {status: 'quiet', memory: null}}, file('2026-12-26T13:01:00.000Z', US_WEEK), file(null, US_WEEK), file('yesterday', US_WEEK)];
  for (const lost of damaged) assert.deepEqual(part((await weekly({us: lost})).text, 'US'), ['<i>The list of this week\'s releases could not be read.</i>'], JSON.stringify(lost));
  // A name or a time that makes no sense is left out, and the rest of the list stands.
  assert.deepEqual(await us(US_BRIEF, {'Retail sales|November 2026': '2026-12-30T13:01:00.000Z', 'GDP|x': 'soon', 'PPI|November 2026': 7}), ['Released: Retail sales (November 2026)']);
});

test('the calls of the week stand with what became of them, and a week without one says nothing of calls', async () => {
  const us = async calls => part((await weekly({state: recordOf(calls)})).text, 'US').slice(1), RESTS = 'The AI\'s daily call rests until we may use a yardstick for it.';
  assert.deepEqual(await us([]), []);
  assert.deepEqual(await us(CALLS.slice(0, 1)), ['🎯 0 of 1 calls right, up to Dec 24. ' + RESTS]);
  assert.deepEqual(await us(CALLS.slice(3)), ['The AI\'s calls: Wed Dec 30 Cautiously Bearish (not judged)']);
  assert.deepEqual(await us([call('2026-12-28', '', 'miss', '2026-12-29')]), ['The AI\'s calls: Mon Dec 28 no verdict ❌', '🎯 0 of 1 calls right, up to Dec 29. ' + RESTS]);
  // A call from before the beta is no part of the record.
  const {phase, ...before} = CALLS[1];
  assert.equal(phase, 'beta');
  assert.deepEqual(await us([before]), []);
});

test('the calendar: an empty week, an old file and an unread one are told apart, and no market is named', async () => {
  const coming = async calendar => part((await weekly({calendar})).text, 'Coming up'), NONE = 'Our calendar lists none of the releases we follow.', [first] = CALENDAR.events;
  assert.deepEqual(await coming({...CALENDAR, notices: [], events: [first]}), [NONE]);
  assert.deepEqual(await coming({generatedAt: '2026-12-15T01:29:44Z', events: [first]}), [NONE, '<i>Our calendar is of Dec 15: a date may be missing or have moved.</i>']);
  for (const calendar of [refused, '', 'null', {}, {events: 'none'}, {...CALENDAR, notices: [], events: []}]) assert.deepEqual(await coming(calendar), ['<i>Our calendar could not be read.</i>'], JSON.stringify(calendar));
  // One damaged entry costs only itself.
  assert.deepEqual(await coming({...CALENDAR, notices: [], events: [event('Broken', 'soon', 'later'), event('Empty', null), CALENDAR.events[2]]}), ['Wed Jan 6: FOMC minutes (US)']);
});

test('text from a file is text, never markup, and the longest week fits a post', async () => {
  const hostile = '<b>x</b> & "y"', shown = {[hostile + '|November 2026']: '2026-12-30T13:01:00.000Z'};
  const {text} = await weekly({us: file(US_BRIEF, shown), calendar: {...CALENDAR, notices: [hostile], events: [event(hostile, '2027-01-06')]}});
  assert.equal(text.split('&lt;b&gt;x&lt;/b&gt; &amp; "y"').length - 1, 3);
  assert.ok(!text.includes('<b>x'));
  // Every release that the briefs follow, in one week, with a call a day and a full calendar.
  const releases = (names, period) => Object.fromEntries(names.map(name => [name + '|' + period, '2026-12-30T13:01:00.000Z']));
  const usNames = ['GDP', 'Personal income and outlays', 'Consumer prices (CPI)', 'Unemployment', 'Retail sales', 'Housing starts', 'New home sales', 'Durable goods orders', 'Trade in goods, advance figure', 'International trade', 'Construction spending', 'Business inventories', 'Factory orders', 'Wholesale trade', 'Fed policy decision', 'Fed meeting minutes'];
  const cnNames = ['Consumer prices (CPI)', 'Producer prices (PPI)', 'Factory survey (PMI)', 'Industrial output', 'Retail sales', 'Fixed-asset investment', 'Property investment', 'Home prices', 'Industrial profits', 'Unemployment', 'GDP', 'Energy output'];
  const days = ['27', '28', '29', '30', '31'].map(day => call('2026-12-' + day, 'Cautiously Bearish', 'flat', '2027-01-01')), state = {mpLedger: {US: days, CN: days}, mpTrackRecord: {US: days, CN: days}};
  const events = Array.from({length: 14}, (_, i) => event('GDP, fourth quarter, second estimate', '2027-01-0' + (3 + i % 7), undefined, i % 2 ? 'CN' : 'US'));
  const full = await weekly({us: file(US_BRIEF, releases(usNames, 'January–November 2026')), cn: file(CN_BRIEF, releases(cnNames, 'January–November 2026')), calendar: {...CALENDAR, events}, state});
  assert.ok(full.text.replaceAll(/<[^>]+>/g, '').length < 4096, String(full.text.length));
});
