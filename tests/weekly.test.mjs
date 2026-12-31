import test from 'node:test';
import assert from 'node:assert/strict';
import {lastBrief, publishers, refused} from './helpers/publishers.mjs';
import {runWorkflow} from './helpers/workflow.mjs';

// The Weekly (W80): the official releases that the week's briefs listed for the first time, what those briefs could not
// check, the AI's calls as long as a week has any, and what the calendar has for the next seven days. This one is of
// Sunday, 3 January 2027, 08:00 in Malaysia, for the days from 27 December to 2 January.
const NOW = Date.parse('2027-01-03T00:00:30Z');
const LONG_AGO = Date.parse('2026-12-01T13:00:00Z'), US_BRIEF = '2027-01-02T13:01:00.000Z', CN_BRIEF = '2027-01-01T08:31:00.000Z';
// The last file of a week with a brief on each of its days, or on `on`. open: what the brief of a day could not check.
const US_DAYS = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], CN_DAYS = US_DAYS.slice(1, 6);
const file = (generatedAt, shown, {status = 'quiet', since = LONG_AGO, on = generatedAt === CN_BRIEF ? CN_DAYS : US_DAYS, open = {}, days} = {}) => {
  const brief = lastBrief(NOW, {since, shown}), {memory} = brief.officialReleases;
  return {...brief, generatedAt, officialReleases: {...brief.officialReleases, status, memory: {...memory, days: days ?? Object.fromEntries(on.map(day => [day + 'T08:31:00.000Z', open[day] ?? []]))}}};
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
First listed in our briefs this week: Durable goods orders (November 2026) · Trade in goods, advance figure (November 2026) · Fed meeting minutes
The AI's calls: Mon Dec 28 Bearish ✅ · Tue Dec 29 Neutral ⚪ too flat to judge · Wed Dec 30 Cautiously Bearish (not judged)
🎯 Daily AI calls are paused. The figures below cover past calls only.
Cumulative score from Dec 23 to Dec 30: 1 of 2 calls right, 1 more too flat to judge.

🇨🇳 <b>China</b>
First listed in our briefs this week: Industrial profits (January–November 2026) · Factory survey (PMI) (December 2026)

🗓️ <b>Coming up</b> · <i>scheduled, by the day in Malaysia</i>
Wed Jan 6: FOMC minutes (US)
Fri Jan 8: Employment Situation, December (US)
Sat Jan 9: Consumer prices, December (China)
<i>China’s statistics bureau had listed no 2027 dates by 30 Dec.</i>

📖 The latest daily briefs, with their sources: <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a>
<i>Information only, not financial advice.</i>`);
  assert.deepEqual(asked, ['latest-us.json', 'latest-cn.json', 'calendar.json'].map(name => 'https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/' + name));
  assert.equal(buttons.length, 3);
});

const NONE = 'No items recorded in the briefs we could check.';
test('the week is seven days of Malaysia\'s calendar', async () => {
  // A brief of 23:59 UTC on Saturday is of Sunday in Malaysia, which the next Weekly covers.
  const at = time => file(US_BRIEF, {'Durable goods orders|November 2026': time});
  for (const [time, listed] of [['2026-12-26T15:59:59.000Z', false], ['2026-12-26T16:00:00.000Z', true], ['2027-01-02T15:59:59.000Z', true], ['2027-01-02T16:00:00.000Z', false]]) {
    assert.deepEqual(part((await weekly({us: at(time)})).text, 'US'), [listed ? 'First listed in our briefs this week: Durable goods orders (November 2026)' : NONE], time);
  }
  // An American evening is the next morning in Malaysia, and an event of a week ahead is the next Weekly's.
  const calendar = {...CALENDAR, notices: [], events: [event('Late', '2027-01-04', '2027-01-04T21:00:00Z'), event('Last day', '2027-01-09', '2027-01-09T15:59:00Z'), event('Too late', '2027-01-09', '2027-01-09T16:00:00Z'),
    event('First day', '2027-01-02', '2027-01-02T16:00:00Z'), event('Past', '2027-01-02', '2027-01-02T15:59:00Z')]};
  assert.deepEqual(part((await weekly({calendar})).text, 'Coming up'), ['Sun Jan 3: First day (US)', 'Tue Jan 5: Late (US)', 'Sat Jan 9: Last day (US)']);
});

test('what the list of releases cannot know is said below it', async () => {
  const us = async (...options) => part((await weekly({us: file(...options)})).text, 'US'), cn = async options => part((await weekly({cn: file(CN_BRIEF, {}, options)})).text, 'China');
  assert.deepEqual(await us(US_BRIEF, {}), [NONE]);
  // Each day's gaps count, not only those of the last brief: a later brief that read everything does not undo them (W89).
  const TAIL = '. A release may be missing here or listed late.</i>', GAPS = {'2026-12-28': ['Census Bureau'], '2026-12-29': ['BEA (personal income)', 'Census Bureau'], '2026-12-31': ['Census Bureau']};
  assert.deepEqual(await us(US_BRIEF, {}, {open: GAPS}), [NONE, '<i>Gaps in our checks: Census Bureau on Dec 28, Dec 29 and Dec 31; BEA (personal income) on Dec 29' + TAIL]);
  assert.deepEqual(await cn({open: Object.fromEntries(CN_DAYS.map(day => [day, ['National Bureau of Statistics']]))}), [NONE, '<i>Gaps in our checks: National Bureau of Statistics in every brief' + TAIL]);
  // They are named beside a release as well.
  assert.deepEqual(await us(US_BRIEF, {'Retail sales|November 2026': '2026-12-30T13:01:00.000Z'}, {status: 'delivered', open: {'2027-01-01': ['BEA (GDP)']}}),
    ['First listed in our briefs this week: Retail sales (November 2026)', '<i>Gaps in our checks: BEA (GDP) on Jan 1' + TAIL]);
  // A day without a brief: the US has one every day, China on weekdays. Two briefs of one day count once, the later one.
  assert.deepEqual(await us('2026-12-31T13:01:00.000Z', {}, {on: US_DAYS.slice(0, 5)}), [NONE, '<i>No brief on record for Jan 1 and Jan 2.</i>']);
  assert.deepEqual(await cn({on: CN_DAYS.filter(day => day !== '2026-12-30')}), [NONE, '<i>No brief on record for Dec 30.</i>']);
  assert.deepEqual(await us(US_BRIEF, {}, {days: {...Object.fromEntries(US_DAYS.map(day => [day + 'T13:01:00.000Z', []])), '2026-12-30T09:00:00.000Z': ['BLS']}}), [NONE]);
  assert.deepEqual(await us(US_BRIEF, {}, {on: ['2026-12-20', ...US_DAYS], open: {'2026-12-20': ['BLS']}}), [NONE], 'the week before is not this one\'s');
  // A list that began in the middle of the week has nothing to say of the days before it.
  assert.deepEqual(await us(US_BRIEF, {}, {since: Date.parse('2026-12-30T13:00:00Z'), on: US_DAYS.slice(4)}), [NONE, '<i>The list begins after our brief of Dec 30.</i>']);
  assert.deepEqual(await us(US_BRIEF, {}, {since: Date.parse('2026-12-30T13:00:00Z'), on: US_DAYS.slice(5)}), [NONE, '<i>The list begins after our brief of Dec 30.</i>', '<i>No brief on record for Dec 31.</i>']);
  // A file that keeps no days knows of its own brief only.
  const alone = async (generatedAt, list) => {
    const brief = file(generatedAt, {}), {memory: {days, ...memory}} = brief.officialReleases;
    return part((await weekly({us: {...brief, officialReleases: {...brief.officialReleases, memory, ...list}}})).text, 'US');
  };
  assert.deepEqual(await alone(US_BRIEF), [NONE]);
  assert.deepEqual(await alone(US_BRIEF, {status: 'partial', gaps: ['BEA (GDP)']}), [NONE, '<i>Gaps in our checks: BEA (GDP) on Jan 2' + TAIL]);
  for (const status of ['partial', 'failed']) assert.deepEqual(await alone(US_BRIEF, {status, gaps: undefined}), [NONE, '<i>Gaps in our checks: one or more publishers on Jan 2' + TAIL]);
  assert.deepEqual(await alone('2026-12-31T13:01:00.000Z'), [NONE, '<i>No brief on record for Jan 1 and Jan 2.</i>']);
  // Without a list of this week nothing is claimed: no file, one of last week, one from before the list, a damaged one.
  // Nor is one from after this Weekly any evidence for it (W90).
  const damaged = [refused, '', 'not JSON', 'null', [], {}, {generatedAt: US_BRIEF}, {generatedAt: US_BRIEF, officialReleases: {status: 'quiet', memory: null}}, file('2026-12-26T13:01:00.000Z', US_WEEK), file(null, US_WEEK), file('yesterday', US_WEEK),
    file('2027-01-03T00:01:00.000Z', US_WEEK)];
  for (const lost of damaged) assert.deepEqual(part((await weekly({us: lost})).text, 'US'), ['<i>The list of this week\'s releases could not be read.</i>'], JSON.stringify(lost));
  // A name or a time that makes no sense is left out, and the rest of the list stands.
  assert.deepEqual(await us(US_BRIEF, {'Retail sales|November 2026': '2026-12-30T13:01:00.000Z', 'GDP|x': 'soon', 'PPI|November 2026': 7}), ['First listed in our briefs this week: Retail sales (November 2026)']);
  assert.deepEqual(await us(US_BRIEF, {}, {days: {...Object.fromEntries(US_DAYS.map(day => [day + 'T13:01:00.000Z', []])), soon: ['BLS'], '2026-12-30T13:02:00.000Z': 'BLS'}}), [NONE]);
});

// L's W90: a damaged time of a listing had become a made-up one, and with it an old release had been called this week's.
test('a listing whose time was lost is no listing of this week, and is named as one we cannot place', async () => {
  const us = async shown => part((await weekly({us: file(US_BRIEF, shown)})).text, 'US'), lost = names => '<i>Our record has lost when these were first listed: ' + names + '.</i>';
  assert.deepEqual(await us({'Retail sales|November 2026': 'before 2026-12-31T13:01:00.000Z'}), [NONE, lost('Retail sales (November 2026)')]);
  assert.deepEqual(await us({'Retail sales|November 2026': 'before 2026-12-31T13:01:00.000Z', 'Fed meeting minutes|monetary20261230a': 'before 2026-12-30T13:01:00.000Z', 'GDP|3rd Quarter 2026': '2026-12-30T13:01:00.000Z'}),
    ['First listed in our briefs this week: GDP (3rd Quarter 2026)', lost('Fed meeting minutes · Retail sales (November 2026)')]);
  // Lost before this week began: then it was not listed in this one, and the Weekly need not speak of it.
  assert.deepEqual(await us({'Retail sales|November 2026': 'before 2026-12-26T13:01:00.000Z'}), [NONE]);
});

test('the calls of the week stand with what became of them, and a week without one says nothing of calls', async () => {
  const us = async calls => part((await weekly({state: recordOf(calls)})).text, 'US').slice(1), PAUSED = '🎯 Daily AI calls are paused.', PAST = PAUSED + ' The figures below cover past calls only.';
  assert.deepEqual(await us([]), []);
  // The call of an earlier week: its score stays on the page.
  assert.deepEqual(await us(CALLS.slice(0, 1)), []);
  assert.deepEqual(await us(CALLS.slice(2, 3)), ['The AI\'s calls: Tue Dec 29 Neutral ⚪ too flat to judge', PAUSED]);
  assert.deepEqual(await us(CALLS.slice(3)), ['The AI\'s calls: Wed Dec 30 Cautiously Bearish (not judged)']);
  assert.deepEqual(await us([call('2026-12-28', '', 'miss', '2026-12-29')]), ['The AI\'s calls: Mon Dec 28 no verdict ❌', PAST, 'Cumulative score from Dec 28 to Dec 29: 0 of 1 calls right.']);
  // A call from before the beta is no part of the record.
  const {phase, ...before} = CALLS[1];
  assert.equal(phase, 'beta');
  assert.deepEqual(await us([before]), []);
});

test('the score goes with the calls of the week: from its first day to its last, and for each market by itself', async () => {
  const PAST = ['🎯 Daily AI calls are paused. The figures below cover past calls only.', 'Cumulative score from Dec 23 to Jan 2: 1 of 2 calls right.'], old = CALLS[0];
  for (const [date, name] of [['2026-12-26'], ['2026-12-27', 'Sun Dec 27'], ['2027-01-02', 'Sat Jan 2'], ['2027-01-03']]) {
    const calls = [old, call(date, 'Bearish', 'hit', '2027-01-02')], expected = name ? ['The AI\'s calls: ' + name + ' Bearish ✅', ...PAST] : [];
    for (const [edition, title, other] of [['US', 'US', 'China'], ['CN', 'China', 'US']]) {
      const state = {mpLedger: {US: [old], CN: [old], [edition]: calls}, mpTrackRecord: {US: [old], CN: [old], [edition]: calls}}, {text} = await weekly({state});
      assert.deepEqual([part(text, title).slice(1), part(text, other).slice(1)], [expected, []], date + ' ' + edition);
    }
  }
  // A Weekly that runs late does not count what was judged after its week.
  const judged = async day => part((await weekly({state: recordOf([old, call('2027-01-02', 'Bearish', 'hit', day)])})).text, 'US').slice(1);
  assert.deepEqual(await judged('2027-01-03'), ['The AI\'s calls: Sat Jan 2 Bearish (not judged)', PAST[0], 'Cumulative score from Dec 23 to Dec 24: 0 of 1 calls right.']);
  assert.deepEqual(await judged(undefined), ['The AI\'s calls: Sat Jan 2 Bearish ✅', PAST[0], 'Cumulative score: 1 of 2 calls right.'], 'a grade that lost its day is still one');
});

test('the calendar: an empty week, an old file and an unread one are told apart, and no market is named', async () => {
  const coming = async calendar => part((await weekly({calendar})).text, 'Coming up'), NONE = 'Our calendar lists none of the releases we follow.', [first] = CALENDAR.events;
  assert.deepEqual(await coming({...CALENDAR, notices: [], events: [first]}), [NONE]);
  assert.deepEqual(await coming({generatedAt: '2026-12-15T01:29:44Z', events: [first]}), [NONE, '<i>Our calendar is of Dec 15: a date may be missing or have moved.</i>']);
  for (const calendar of [refused, '', 'null', {}, {events: 'none'}, {...CALENDAR, notices: [], events: []}]) assert.deepEqual(await coming(calendar), ['<i>Our calendar could not be read.</i>'], JSON.stringify(calendar));
  // One that is made later, or that does not say when, is no calendar of this Sunday: neither its days nor its notices count (W90).
  for (const generatedAt of ['2027-01-03T00:01:00Z', undefined, 'someday']) assert.deepEqual(await coming({...CALENDAR, generatedAt}), ['<i>Our calendar could not be read.</i>'], generatedAt);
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
  const GAPS = ['Federal Reserve', 'BEA (personal income)', 'Census Bureau', 'BLS (consumer prices, unemployment)'], open = Object.fromEntries(US_DAYS.map((day, i) => [day, GAPS.filter((_, k) => (i + k) % 3)]));
  const full = await weekly({us: file(US_BRIEF, releases(usNames, 'January–November 2026'), {open, on: US_DAYS.slice(1)}), cn: file(CN_BRIEF, releases(cnNames, 'January–November 2026'), {on: CN_DAYS.slice(0, 3)}), calendar: {...CALENDAR, events}, state});
  assert.ok(full.text.includes('Gaps in our checks: ') && full.text.includes('No brief on record for '));
  assert.ok(full.text.replaceAll(/<[^>]+>/g, '').length < 4096, String(full.text.length));
});
