import test from 'node:test';
import assert from 'node:assert/strict';
import {china, feed, follow, item, listing, refused, releasePage, us} from './helpers/releases.mjs';

// W77. Selected official releases since the last brief, from the publishers to the field that the post, the page and
// the next brief read. Every run below is the real fetch code; a brief after another reads what that one published.
const news = ({data}) => data.officialReleases;
const cards = run => news(run).items.map(({from, text}) => [from, text]);
const sources = run => news(run).items.map(({from}) => from);
const sentences = run => news(run).items.map(({text}) => text);
const failures = ({data}) => data._health.failed.map(({source}) => source);
// The last brief: `withRecord` as published since W77, `before` as published until then.
const withRecord = (generatedAt, {since = '2026-11-01T13:00:00.000Z', shown = {}, months = {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'}} = {}) =>
  ({generatedAt, officialReleases: {status: 'quiet', checked: [], notes: [], items: [], memory: {since, shown, months}}});
const before = (generatedAt, cpi = 'Oct 2026', jobs = 'Oct 2026') =>
  ({generatedAt, economic: [{factKey: 'gdpValue', period: 'Jul 2026'}, {factKey: 'cpiValue', period: cpi}, {factKey: 'unemploymentValue', period: jobs}]});

// 23 December 2026 in the publishers' words, and the briefs around it.
const RELEASED = 'Wed, 23 Dec 2026 08:30:00 EST';
const DEC23 = '2026-12-23T13:02:00.000Z', DEC24 = '2026-12-24T13:01:00.000Z', DEC25 = '2026-12-25T13:01:00.000Z', DEC26 = '2026-12-26T13:01:00.000Z';
const INCOME = item({title: 'Personal Income and Outlays, November 2026', at: RELEASED, link: 'https://www.bea.gov/news/2026/personal-income-november-2026',
  text: ' <p>Personal income increased $94.3 billion (0.3 percent at a monthly rate) in November, according to estimates released today by the U.S. Bureau of Economic Analysis (BEA). '
    + 'Disposable personal income (DPI)-personal income less personal current taxes-increased $85.6 billion (0.3 percent), and personal consumption expenditures (PCE) increased $89.2 billion (0.4 percent).</p> '});
const GDP = item({title: 'GDP, (Third Estimate), Industries, Corporate Profits, State GDP, and State Personal Income, 3rd Quarter 2026', at: RELEASED, link: 'www.bea.gov/news/2026/gdp-third-estimate',
  text: '<p>Real gross domestic product (GDP) increased at an annual rate of 4.3 percent in the third quarter of 2026 (July, August, and September), according to the third estimate released today '
    + 'by the U.S. Bureau of Economic Analysis (BEA). In the second quarter, real GDP increased 2.2 percent.</p>'});
const DURABLE = item({title: "Advance Monthly Manufacturers' Shipments, Inventories, and Orders", at: RELEASED,
  text: 'New orders for manufactured durable goods in November decreased $5.7 billion or 1.6 percent to $340.6 billion.<p><br>November 2026: -1.6° % Change<br>October 2026 (r): +0.1° % Change<br></p>'});
const HOMES = item({title: 'New Home Sales', at: 'Wed, 23 Dec 2026 10:00:00 EST',
  text: 'Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 562,000.  This is 11.1 percent (+/- 11.5%)* below the revised October 2026 estimate of 632,000.'
    + '<p><br>November 2026: -11.1* % Change<br></p>'});

test('US: each release is quoted in its publisher\'s words, dated, linked and shown in one brief only', async () => {
  const feeds = {BEA: [INCOME, GDP], 'Census Bureau': [HOMES, DURABLE]};
  const run = await us({feeds, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(cards(run), [
    ['BEA, Dec 23', 'Real gross domestic product (GDP) increased at an annual rate of 4.3 percent in the third quarter of 2026 (third estimate).'],
    ['BEA, Dec 23', 'Personal income increased $94.3 billion (0.3 percent at a monthly rate) in November; personal consumption expenditures (PCE) increased $89.2 billion (0.4 percent).'],
    ['Census Bureau, Dec 23', 'New orders for manufactured durable goods in November decreased $5.7 billion or 1.6 percent to $340.6 billion.'],
    ['Census Bureau, Dec 23', 'Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 562,000. This is 11.1 percent (+/- 11.5%) below the revised October 2026 estimate of 632,000.'],
  ]);
  assert.deepEqual(news(run).items.map(({name, period}) => [name, period]), [['GDP', '3rd Quarter 2026, third estimate'], ['Personal income and spending', 'November 2026'],
    ['Durable goods orders', 'November 2026'], ['New home sales', 'November 2026']]);
  assert.deepEqual(news(run).items.map(({url}) => url).slice(0, 2), ['https://www.bea.gov/news/2026/gdp-third-estimate', 'https://www.bea.gov/news/2026/personal-income-november-2026']);
  assert.deepEqual(news(run).items.map(({published}) => published).slice(2), ['2026-12-23T13:30:00.000Z', '2026-12-23T15:00:00.000Z']);
  assert.deepEqual([news(run).status, news(run).notes], ['delivered', ['Census Bureau links open the newest release.']]);
  // The next brief reads what this one published, and has nothing new.
  const next = await us({feeds, previous: follow(run, DEC24), now: DEC25});
  assert.deepEqual(news(next), {status: 'quiet', checked: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS (through FRED)'],
    notes: ['None. Checked: Federal Reserve, BEA, Census Bureau, BLS (through FRED).'], items: [], memory: news(run).memory});
  // A second run on the same day repeats the list: its post is the one that readers keep.
  const again = await us({feeds, previous: follow(run, DEC24), now: '2026-12-24T14:30:00Z'});
  assert.deepEqual(cards(again), cards(run));
  assert.deepEqual(news(again).memory, news(run).memory, 'the time of the first listing stays');
});

test('US: a policy decision is read from the statement itself, and its companion notice adds no card', async () => {
  const link = 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm', at = '<![CDATA[Wed, 09 Dec 2026 19:00:00 GMT]]>';
  const statement = item({title: 'Federal Reserve issues FOMC statement', link: '<![CDATA[' + link + ']]>', at});
  const companion = item({title: 'Federal Reserve Board announces approval of related discount rate actions', at});
  const minutes = item({title: 'Minutes of the Federal Open Market Committee, October 27-28, 2026', at});
  const request = {feeds: {'Federal Reserve': [companion, minutes, statement]}, previous: withRecord('2026-12-09T13:01:00Z'), now: '2026-12-10T13:01:00Z'};
  const page = '<p>In support of its goals, the Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent. In considering…</p>';
  const run = await us({...request, pages: {[link]: page}});
  assert.deepEqual(cards(run), [
    ['Federal Reserve, Dec 9', 'The Federal Open Market Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent.'],
    ['Federal Reserve, Dec 9', 'Minutes of the Federal Open Market Committee, October 27-28, 2026.'],
  ]);
  assert.equal(run.requested.filter(({url}) => url.includes('/pressreleases/')).length, 1, 'only the new statement is read');
  // Without the page the release is still named, and no decision is guessed.
  for (const answer of [refused, '<p>Page not found</p>']) {
    const unread = await us({...request, pages: {[link]: answer}});
    assert.equal(sentences(unread)[0], 'Federal Reserve issues FOMC statement.');
    assert.ok(failures(unread).includes('Fed policy decision release'));
  }
});

test('US: the national GDP release is found under every title it has had; the state and county ones are left out', async () => {
  const titles = [['GDP (Advance Estimate), 3rd Quarter 2026', '3rd Quarter 2026, advance estimate'], ['GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026', '3rd Quarter 2026, second estimate'],
    ['Gross Domestic Product, 3rd Quarter 2025 (Initial Estimate) and Corporate Profits (Preliminary)', '3rd Quarter 2025, initial estimate'],
    ['GDP (Advance Estimate), 4th Quarter and Year 2025', '4th Quarter and Year 2025, advance estimate'],
    ['GDP by County and Personal Income by County, 2025'], ['Gross Domestic Product by State and Personal Income by State, 3rd Quarter 2025'], ['Gross Domestic Product for Guam, 2022']];
  for (const [title, period] of titles) {
    const run = await us({feeds: {BEA: [item({title, text: '<p>Real GDP increased.</p>', at: RELEASED})]}, previous: withRecord(DEC23), now: DEC24});
    assert.deepEqual(news(run).items.map(release => release.period), period ? [period] : [], title);
  }
  const text = '<p>Real GDP in the U.S. economy increased 2.1 percent, according to the advance estimate released today by the U.S. Bureau of Economic Analysis. More follows.</p>';
  const run = await us({feeds: {BEA: [item({title: titles[0][0], text, at: RELEASED})]}, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(sentences(run), ['Real GDP in the U.S. economy increased 2.1 percent (advance estimate).']);
});

test('US: a summary or a link of an unexpected form is left out, and the release is named all the same', async () => {
  const generic = 'Personal income and spending, November 2026: released; see the publisher\'s page for the figures.';
  for (const [change, text, url] of [
    [entry => entry.replace(/<description>.*<\/description>/, '<description></description>'), generic, 'https://www.bea.gov/news/2026/personal-income-november-2026'],
    [entry => entry.replace('Personal income increased', 'Personal income ' + 'rose and fell '.repeat(90)), generic, 'https://www.bea.gov/news/2026/personal-income-november-2026'],
    [entry => entry.replace(/<link>.*<\/link>/, '<link>javascript:alert(1)</link>'), undefined, null],
    [entry => entry.replace(/<link>.*<\/link>/, '<link></link>'), undefined, null],
  ]) {
    const {items} = news(await us({feeds: {BEA: [change(INCOME)]}, previous: withRecord(DEC23), now: DEC24}));
    assert.deepEqual([items.length, items[0].text === generic, items[0].url], [1, text === generic, url]);
  }
});

test('US: a time without a zone is not trusted, and a release stamped after the run waits for the next brief', async () => {
  const stamped = (at, previous = withRecord(DEC23), now = DEC24) => us({feeds: {BEA: [INCOME.replace(RELEASED, at)]}, previous, now});
  for (const at of ['Wed, 23 Dec 2026 23:30:00', 'soon', '']) {
    const run = await stamped(at);
    assert.deepEqual([news(run).status, news(run).items], ['partial', []], at + ': no quiet day is claimed');
    assert.deepEqual(news(run).notes, ['None found. Checked: Federal Reserve, BEA, Census Bureau, BLS (through FRED).', 'Left out, without a readable date: Personal income and spending.']);
    // With its time in place, the next brief has it, and says that it is late.
    const next = await stamped(RELEASED, follow(run, DEC24), DEC25);
    assert.deepEqual(sources(next), ['BEA, Dec 23 (missed by the last brief)']);
  }
  // An entry from weeks ago needs no zone to be old.
  assert.equal(news(await stamped('Wed, 28 Oct 2026 08:30:00')).status, 'quiet');
  assert.equal(news(await stamped('Wed, 23 Dec 2026 08:30:00 -0500')).items[0].published, '2026-12-23T13:30:00.000Z');
  const early = await stamped('Thu, 24 Dec 2026 08:30:00 EST');
  assert.equal(news(early).status, 'quiet');
  assert.deepEqual(sources(await stamped('Thu, 24 Dec 2026 08:30:00 EST', follow(early, DEC24), DEC25)), ['BEA, Dec 24']);
});

test('US: a publisher that could not be read is named, and its release follows in the next brief, marked as missed', async () => {
  const census = {'Census Bureau': [DURABLE]};
  // Refused, a web page, nothing at all, a feed without entries, and one whose titles name none of the releases.
  for (const failure of [refused, '<!doctype html><title>Before you continue</title>', '', feed(), feed(item({title: 'Data tools, updated', at: RELEASED}))]) {
    // The first brief of this kind has no record of earlier ones: a failure then loses nothing either.
    for (const previous of [before(DEC23), withRecord(DEC23)]) {
      const first = await us({feeds: {BEA: failure, ...census}, previous, now: DEC24});
      assert.deepEqual([sources(first), news(first).notes, news(first).status], [['Census Bureau, Dec 23'], ['Not read: BEA.', 'Census Bureau links open the newest release.'], 'delivered']);
      const next = await us({feeds: {BEA: [INCOME], ...census}, previous: follow(first, DEC24), now: DEC25});
      assert.deepEqual(sources(next), ['BEA, Dec 23 (missed by the last brief)']);
      assert.equal(news(await us({feeds: {BEA: [INCOME], ...census}, previous: follow(next, DEC25), now: DEC26})).status, 'quiet');
    }
  }
  const none = await us({feeds: {BEA: refused, 'Census Bureau': refused, 'Federal Reserve': refused}, cpi: null, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([news(none).status, news(none).checked, news(none).notes], ['failed', [], ['None listed: no publisher could be read.']]);
});

test('US: what came out after the reported close says so, also when it is late', async () => {
  // In summer 8:30 in New York is 20:30 in Malaysia: half an hour before the brief, and after the close it reports.
  const summer = {feeds: {BEA: [GDP.replace(RELEASED, 'Thu, 30 Jul 2026 08:30:00 EDT')]}, previous: withRecord('2026-07-29T13:01:00Z', {since: '2026-06-01T13:00:00.000Z'}), now: '2026-07-30T13:01:00Z'};
  assert.deepEqual(sources(await us({...summer, closed: '2026-07-29T20:26:00Z'})), ['BEA, Jul 30 (after the close shown)']);
  assert.deepEqual(sources(await us(summer)), ['BEA, Jul 30'], 'without a quote no close is shown, and nothing is claimed about it');
  // 16:10 in New York, before the closing print arrives at 16:26: the market had closed at 16:00.
  const evening = at => us({feeds: {BEA: [INCOME.replace(RELEASED, at)]}, previous: withRecord(DEC23), now: DEC24, closed: '2026-12-23T21:26:00Z'});
  assert.deepEqual(sources(await evening('Wed, 23 Dec 2026 16:10:00 EST')), ['BEA, Dec 23 (after the close shown)']);
  assert.deepEqual(sources(await evening('Wed, 23 Dec 2026 15:59:00 EST')), ['BEA, Dec 23']);
  // The market was closed on the 25th, so the brief of the 26th still shows the close of the 24th, at 13:00.
  const late = {feeds: {BEA: [INCOME.replace(RELEASED, 'Thu, 24 Dec 2026 15:00:00 EST')]}, previous: withRecord(DEC25), now: DEC26, closed: '2026-12-24T18:26:00Z'};
  assert.deepEqual(sources(await us(late)), ['BEA, Dec 24 (after the close shown; missed by the last brief)']);
});

test('US: one release at two addresses is one card, and a new estimate of a quarter is a release of its own', async () => {
  const run = await us({feeds: {'Census Bureau': [HOMES, HOMES.replace('gov/release', 'gov/copy')]}, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(news(run).items.map(({url}) => url), ['https://example.gov/release']);
  const second = {'GDP|2026-11-25|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z'};
  assert.match(sentences(await us({feeds: {BEA: [GDP]}, previous: withRecord(DEC23, {shown: second}), now: DEC24}))[0], /\(third estimate\)\.$/);
});

const askedOfFred = ({requested}) => requested.map(({url}) => /\/fred\/series\?series_id=(\w+)/.exec(url)?.[1]).filter(Boolean);
const DEC10 = '2026-12-10T13:01:00.000Z', DEC11 = '2026-12-11T13:01:00.000Z', DEC12 = '2026-12-12T13:01:00.000Z', DEC13 = '2026-12-13T13:01:00.000Z';
const november = {cpi: '2026-11', updated: {CPIAUCSL: '2026-12-10 08:03:12-06', CPIAUCNS: '2026-12-10 08:03:12-06', UNRATE: '2026-12-10 07:50:09-06'}};
const NOVEMBER_CPI = ['BLS, updated on FRED Dec 10', 'Consumer prices (CPI): the Nov 2026 figure is out, shown under Economy.'];

test('US: a new month of the labour department\'s figures is a release, dated by FRED\'s own update', async () => {
  for (const previous of [before(DEC10), withRecord(DEC10)]) {
    const run = await us({...november, previous, now: DEC11});
    assert.deepEqual(cards(run), [NOVEMBER_CPI]);
    assert.deepEqual(askedOfFred(run), ['CPIAUCNS'], 'asked only for the month that is new, of the series that the economy line reads');
    assert.ok(run.requested.some(({url}) => url.includes('observations?series_id=CPIAUCNS&')));
    assert.deepEqual([news(run).items[0].url, news(run).notes], ['https://www.bls.gov/news.release/cpi.nr0.htm', ['BLS links open the newest release.']]);
    assert.deepEqual(cards(await us({...november, previous: follow(run, DEC11), now: '2026-12-11T14:30:00Z'})), [NOVEMBER_CPI], 'a second run on the same day shows it again');
    // FRED updates the series again when the department revises it: that makes no new month.
    const revised = {...november, updated: {...november.updated, CPIAUCSL: '2026-12-12 07:00:00-06', CPIAUCNS: '2026-12-12 07:00:00-06'}};
    const next = await us({...revised, previous: follow(run, DEC11), now: DEC12});
    assert.deepEqual([news(next).status, askedOfFred(next)], ['quiet', []]);
    // Nor does an earlier month, when FRED holds the newest one back for a day.
    const earlier = await us({...november, cpi: '2026-10', previous: follow(run, DEC11), now: DEC12});
    assert.deepEqual([news(earlier).status, askedOfFred(earlier), news(earlier).memory.months['Consumer prices (CPI)']], ['quiet', [], 'Nov 2026']);
    // Nor does a figure that is missing for a day.
    const gone = await us({...november, cpi: null, previous: follow(next, DEC12), now: DEC13});
    assert.deepEqual([news(gone).status, news(gone).notes[1]], ['partial', 'Not read: BLS (through FRED).']);
    const back = await us({...november, previous: follow(gone, DEC13), now: '2026-12-14T13:01:00Z'});
    assert.deepEqual([news(back).status, askedOfFred(back)], ['quiet', []]);
  }
});

test('US: a labour release that cannot be dated is named and tried again, in the first brief as in any other', async () => {
  for (const [label, months] of [['Consumer prices (CPI)', {cpi: '2026-11'}], ['Unemployment', {jobs: '2026-11'}]]) {
    for (const previous of [before(DEC10), withRecord(DEC10)]) {
      for (const stamp of [undefined, 'not a time', '2026']) {
        const undated = {...months, updated: {CPIAUCSL: stamp, CPIAUCNS: stamp, UNRATE: stamp}};
        const first = await us({...undated, previous, now: DEC11});
        assert.deepEqual([cards(first), news(first).status, news(first).notes[1]], [[], 'partial', 'Left out, without a readable date: ' + label + '.']);
        // A second failure still loses nothing.
        const second = await us({...undated, previous: follow(first, DEC11), now: DEC12});
        assert.equal(news(second).status, 'partial');
        const third = await us({...months, updated: november.updated, previous: follow(second, DEC12), now: DEC13});
        assert.deepEqual(sources(third), ['BLS, updated on FRED Dec 10 (missed by the last brief)']);
        assert.equal(news(await us({...months, updated: november.updated, previous: follow(third, DEC13), now: '2026-12-14T13:01:00Z'})).status, 'quiet');
      }
    }
  }
  // One figure missing: the department counts as not read, and the other figure's release is still shown.
  const half = await us({...november, jobs: null, previous: withRecord(DEC10), now: DEC11});
  assert.deepEqual([cards(half), news(half).notes[0]], [[NOVEMBER_CPI], 'Not read: BLS (through FRED).']);
  assert.ok(failures(half).includes('BLS Unemployment'));
});

test('the record of earlier briefs: without one the brief says so, and an unread day is named as a gap', async () => {
  const LOST = 'The record of earlier briefs could not be read, so a release may be missing or repeated.';
  const income = {feeds: {BEA: [INCOME]}, now: DEC24};
  // Neither address answers, the answer is no brief, or its step kept no record: a day back is the best guess.
  for (const previous of [refused, 'not a brief', null, {generatedAt: 'someday'}, {generatedAt: DEC23, officialReleases: {memory: null}}, {generatedAt: DEC23, officialReleases: {memory: {since: 'x', shown: 7}}}]) {
    const run = await us({...income, previous});
    assert.deepEqual([sources(run), news(run).notes], [['BEA, Dec 23'], [LOST]]);
    assert.deepEqual(news(await us({feeds: {}, previous, now: DEC24})).status, 'partial', 'no quiet day without a record');
    assert.deepEqual([news(await us({...income, previous: follow(run, DEC24), now: DEC25})).status], ['quiet'], 'the record starts again');
  }
  // The committed file is out of reach, and the website's copy answers.
  const served = await us({...income, previous: refused, served: withRecord(DEC23)});
  assert.deepEqual([sources(served), news(served).notes, failures(served).includes('Last published brief')], [['BEA, Dec 23'], [], true]);
  // The brief of the 24th went out as a post, and its file was never published: it may have listed this one.
  const gap = await us({...income, feeds: {BEA: [INCOME], 'Census Bureau': [HOMES.replace('Wed, 23 Dec', 'Thu, 24 Dec')]}, previous: withRecord(DEC23), now: DEC25});
  assert.deepEqual(sources(gap), ['BEA, Dec 23 (may repeat an earlier post)', 'Census Bureau, Dec 24']);
  // A damaged entry is left behind and troubles no later run.
  const damaged = withRecord(DEC23, {since: '2026-12-01T13:00:00.000Z', shown: {'GDP|x': 'yesterday', 'GDP|y': '2027-05-01T00:00:00.000Z', 'GDP|z': '2026-12-01T13:01:00.000Z'}, months: {'Consumer prices (CPI)': 7, Unemployment: 'Oct 2026'}});
  const mended = await us({...income, previous: damaged});
  assert.deepEqual(Object.keys(news(mended).memory.shown), ['GDP|z', 'Personal income and spending|2026-12-23|November 2026']);
  assert.deepEqual(news(mended).memory.months, {Unemployment: 'Oct 2026', 'Consumer prices (CPI)': 'Oct 2026'});
});

test('the first brief of this kind starts from the one before it, and the record stays short', async () => {
  const income = {feeds: {BEA: [INCOME]}, now: DEC24};
  assert.equal(news(await us({...income, previous: before('2026-12-23T14:00:00Z')})).status, 'quiet', 'released before the last brief');
  assert.deepEqual(news(await us({...income, previous: before(DEC23)})).memory, {since: DEC23, shown: {'Personal income and spending|2026-12-23|November 2026': DEC24},
    months: {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'}});
  // After 45 days an entry is dropped, and its release is too old to come back.
  const shown = {'Personal income and spending|2026-12-23|November 2026': DEC24, 'Retail sales|2026-11-17|October 2026': '2026-11-18T13:01:00.000Z'};
  const later = await us({...income, previous: withRecord('2027-01-05T13:01:00Z', {shown}), now: '2027-01-06T13:01:00Z'});
  assert.deepEqual(Object.keys(news(later).memory.shown), ['Personal income and spending|2026-12-23|November 2026']);
  const spring = await us({...income, previous: withRecord('2027-03-05T13:01:00Z', {shown}), now: '2027-03-06T13:01:00Z'});
  assert.deepEqual([news(spring).status, news(spring).memory.shown], ['quiet', {}]);
});

// ---- China ----
const PROFITS = ['2026-12-27', '2026年1—11月份全国规模以上工业企业利润增长14.8%'];
const PROFITS_PAGE = {t20261227_1: releasePage('2026/12/27 09:30', '1—11月份，全国规模以上工业企业实现利润总额 70000 亿元，同比增长 14.8% （按可比口径计算）。')};
const PROFITS_CARD = ['National Bureau of Statistics, Dec 27', 'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.'];
const FRIDAY = '2026-12-25T08:31:00.000Z', MONDAY = '2026-12-28T08:31:00.000Z', TUESDAY = '2026-12-29T08:31:00.000Z', WEDNESDAY = '2026-12-30T08:31:00.000Z';
const dec15 = (title, page, more = {}) => china({rows: [['2026-12-15', title]], releases: page === undefined ? {} : {t20261215_1: page}, previous: withRecord('2026-12-14T08:31:00Z'), now: '2026-12-15T08:31:00Z', ...more});

test('China: the bureau\'s titles become fixed English sentences with their figure and period', async () => {
  const cases = [
    [PROFITS[1], '同比增长14.8%', 'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.'],
    ['2025年全国规模以上工业企业利润增长0.6%', '比上年增长0.6%', 'Profits at larger industrial firms rose 0.6% from a year earlier in 2025.'],
    ['2026年11月份规模以上工业增加值增长4.6%', '规模以上工业增加值同比 实际 增长 4.6% （均为扣除价格因素的实际增长率）。', 'Industrial output rose 4.6% from a year earlier in November 2026.'],
    ['2026年1—11月份社会消费品零售总额增长1%', '同比增长1%', 'Retail sales rose 1.0% from a year earlier in January–November 2026.'],
    ['2026年上半年社会消费品零售总额增长1.3%', '比上年同期增长1.3%', 'Retail sales rose 1.3% from a year earlier in the first half of 2026.'],
    ['2025年12月份社会消费品零售总额下降0.9%', '同比下降0.9%', 'Retail sales fell 0.9% from a year earlier in December 2025.'],
    ['2026年11月份社会消费品零售总额增长0.0%', '同比增长0.0%', 'Retail sales were unchanged from a year earlier in November 2026.'],
    // These state their basis themselves, or name a share instead of a change.
    ['2026年1—2月份全国固定资产投资同比增长1.8%', '', 'Fixed-asset investment rose 1.8% from a year earlier in January–February 2026.'],
    ['2026年三季度全国规模以上工业产能利用率为73.1%', '', 'Industrial firms used 73.1% of their capacity in the third quarter of 2026.'],
    ['2026年11月份70个大中城市商品住宅销售价格变动情况', '', 'Home prices in 70 cities, November 2026: released; see the publisher\'s page for the figures.'],
  ];
  for (const [title, text, sentence] of cases) {
    const run = await dec15(title, releasePage('2026/12/15 10:00', text));
    assert.deepEqual(cards(run), [['National Bureau of Statistics, Dec 15', sentence]], title);
    assert.deepEqual([news(run).items[0].url, news(run).items[0].published], ['https://www.stats.gov.cn/sj/zxfb/202612/t20261215_1.html', '2026-12-15T02:00:00.000Z']);
  }
});

test('China: a change is called one from a year earlier only where the bureau says so', async () => {
  const retail = '2026年11月份社会消费品零售总额', generic = 'Retail sales, November 2026: released; see the publisher\'s page for the figures.';
  const cases = [
    ['环比下降0.3%', '环比下降0.3%', generic],                         // the month before
    ['同比增长1.3%环比下降0.3%', '', generic], ['环比下降0.3%同比增长1.3%', '', generic],
    ['降幅收窄', '', generic],
    // A bare change counts once the text gives that very figure with its basis.
    ['下降0.3%', '社会消费品零售总额环比下降0.3%，同比增长1.3%。', generic], ['下降0.3%', '社会消费品零售总额下降0.3%。', generic], ['下降0.3%', '<b>同比</b>下降10.3%。', generic],
    ['下降0.3%', '实现出口交货值 14032 亿元，同比 名义 下降 0.3% 。', generic],   // at current prices: another figure
    ['下降0.3%', '社会消费品零售总额 41000 亿元， 同比 下降 0.3% 。', 'Retail sales fell 0.3% from a year earlier in November 2026.'],
    ['同比下降0.3%', '', 'Retail sales fell 0.3% from a year earlier in November 2026.'],
  ];
  for (const [words, text, sentence] of cases) assert.deepEqual(sentences(await dec15(retail + words, releasePage('2026/12/15 10:00', text))), [sentence], words + ' / ' + text);
  // Without its page the bare change stays out.
  const unread = await dec15(retail + '增长1.3%');
  assert.deepEqual([sentences(unread), failures(unread).at(-1)], [[generic], 'Retail sales release']);
});

test('China: a figure that stands only on the release\'s page is read there, and never guessed', async () => {
  const cases = [
    ['2026年1—11月份全国固定资产投资基本情况', '2026 年 1 — 11 月份，全国固定资产投资（不含农户） 404567 亿元， 同比下降 8.9% 。其中，民间固定资产投资同比下降 9.9% 。',
      'Fixed-asset investment fell 8.9% from a year earlier in January–November 2026.', 'Fixed-asset investment, January–November 2026'],
    ['2026年全国房地产市场基本情况', '2026 年，全国房地产开发投资 64000 亿元，比上年下降 22.1% ；其中，住宅投资下降 21.0% 。',
      'Property development investment fell 22.1% from a year earlier in 2026.', 'Property development investment, 2026'],
    ['前三季度经济运行总体平稳高质量发展取得新成效', '国内生产总值：初步核算，前三季度国内生产总值 1050000 亿元，按不变价格计算，同比增长 4.6% 。分季度看，一季度增长 5.0% 。',
      'GDP rose 4.6% from a year earlier in the first three quarters of 2026.', 'GDP, the first three quarters of 2026'],
  ];
  for (const [title, page, sentence, name] of cases) {
    assert.deepEqual(sentences(await dec15(title, releasePage('2026/12/15 10:00', page))), [sentence]);
    // The last pages state the change of one part only, in the next sentence or in the same one.
    const total = page.slice(0, page.indexOf('亿元') + 2), partOnly = words => releasePage('2026/12/15 10:00', total + words);
    for (const answer of [undefined, '<p>页面维护中</p>', partOnly('。其中，民间投资同比下降 9.9% 。'), partOnly('，其中民间投资同比下降 9.9% 。')]) {
      const run = await dec15(title, answer);
      assert.deepEqual(sentences(run), [name + ': released; see the publisher\'s page for the figures.']);
      assert.equal(failures(run).filter(source => source.endsWith(' release')).length, 1);
    }
  }
});

test('China: prices and the PMI are the brief\'s own figures, and only for the month the title names', async () => {
  const pmi = ['2026-12-09', '2026年11月中国采购经理指数运行情况', 'pmi'];
  const releases = {pmi: releasePage('2026/12/09 09:30', '制造业采购经理指数（PMI）为49.4%，比上月上升0.1个百分点。', '非制造业商务活动指数为49.7%。')};
  const request = {releases, previous: withRecord('2026-12-08T01:00:00Z'), now: '2026-12-09T08:31:00Z'};
  const run = await china({...request, rows: [['2026-12-09', '2026年11月份居民消费价格同比上涨0.6%', 'cpi'], ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨5.3%环比下降0.3%', 'ppi'],
    ['2026-12-08', '2026年10月份工业生产者出厂价格同比上涨5.7%环比上涨0.2%', 'old'], pmi]});
  assert.deepEqual(sentences(run), ['Consumer prices (CPI) rose 0.6% from a year earlier in November 2026.', 'Factory-gate prices (PPI) rose 5.3% from a year earlier in November 2026.',
    'Factory-gate prices (PPI), October 2026: released; see the publisher\'s page for the figures.',
    'The manufacturing PMI was 49.4 in November 2026, the non-manufacturing index 49.7. Above 50 means growth on the month before.'], 'October never carries November\'s figure');
  assert.equal(new Set(Object.keys(news(run).memory.shown)).size, 4, 'each is on record by itself');
});

test('China: the release\'s page gives its time, so what came after the close is known', async () => {
  const at = (time, closed = '2026-12-15T07:00:24Z') => dec15('2026年11月份70个大中城市商品住宅销售价格变动情况', time && releasePage(time), {closed});
  assert.deepEqual(sources(await at('2026/12/15 09:30')), ['National Bureau of Statistics, Dec 15']);
  assert.deepEqual(sources(await at('2026/12/15 14:59')), ['National Bureau of Statistics, Dec 15']);
  // On 17 August 2026 three releases came out at the closing bell itself, before the closing print of 15:00:24.
  assert.deepEqual(sources(await at('2026/12/15 15:00')), ['National Bureau of Statistics, Dec 15 (after the close shown)']);
  // Without a time only the day is known; and a page about another day proves nothing.
  for (const time of [undefined, '2026/12/14 09:30', '2026/12/15 25:99']) {
    const run = await at(time);
    assert.deepEqual([sources(run), news(run).items[0].published], [['National Bureau of Statistics, Dec 15 (may have come after the close shown)'], '2026-12-15']);
  }
  // A holiday: the brief still shows the close of the session before.
  assert.deepEqual(sources(await at('2026/12/15 09:30', '2026-12-14T07:00:24Z')), ['National Bureau of Statistics, Dec 15 (after the close shown)']);
});

test('China: a weekend release appears once, in Monday\'s brief, and the rest of the list is left out', async () => {
  const other = ['2026-12-28', '2026年12月中旬流通领域重要生产资料市场价格变动情况'];
  const rows = [other, PROFITS, ['2026-12-25', '2025年经济发展新动能指数增长12.5%'], ['2026-12-25', '11月份国民经济延续稳中有进发展态势'], ['2026-12-25', '2026年前三季度居民收入和消费支出情况']];
  const monday = await china({rows, releases: PROFITS_PAGE, previous: before(FRIDAY), now: MONDAY, closed: '2026-12-28T07:00:24Z'});
  assert.deepEqual(cards(monday), [PROFITS_CARD]);
  // Pushed to the list's second page, it is still found.
  const pages = [listing(other), listing(...rows)];
  assert.deepEqual(cards(await china({pages, releases: PROFITS_PAGE, previous: before(FRIDAY), now: MONDAY})), [PROFITS_CARD]);
  const tuesday = await china({rows, releases: PROFITS_PAGE, previous: follow(monday, MONDAY), now: TUESDAY});
  assert.deepEqual(news(tuesday), {status: 'quiet', checked: ['National Bureau of Statistics'], notes: ['None. Checked: National Bureau of Statistics.'], items: [], memory: news(monday).memory});
  assert.ok(!tuesday.requested.some(({url}) => url.includes('t20261227')), 'its page is not read again');
  // Without a record the days since Friday count, and on a Tuesday only the day before.
  assert.equal(news(await china({rows, releases: PROFITS_PAGE, previous: refused, now: MONDAY})).items.length, 1);
  assert.equal(news(await china({rows, releases: PROFITS_PAGE, previous: refused, now: TUESDAY})).items.length, 0);
});

test('China: a list that could not be read on the first day loses nothing', async () => {
  // Refused, a page without a list, a list without days, and one that names none of the releases.
  const dateless = listing(PROFITS, ['2026-11-27', '2026年1—10月份全国规模以上工业企业利润增长16.1%']).replaceAll(/\d{4}-\d{2}-\d{2}/g, '');
  for (const page of [refused, '<p>页面维护中</p>', dateless, listing(['2026-12-28', '2026年12月中旬流通领域重要生产资料市场价格变动情况'])]) {
    for (const previous of [before(FRIDAY), withRecord(FRIDAY)]) {
      const monday = await china({pages: [page], previous, now: MONDAY});
      assert.deepEqual([news(monday).status, news(monday).notes], ['failed', ['None listed: no publisher could be read.']]);
      assert.deepEqual(news(monday).memory.shown, {}, 'nothing is marked as shown');
      const tuesday = await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: follow(monday, MONDAY), now: TUESDAY});
      assert.deepEqual(cards(tuesday), [[PROFITS_CARD[0] + ' (missed by the last brief)', PROFITS_CARD[1]]]);
      assert.equal(news(await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: follow(tuesday, TUESDAY), now: WEDNESDAY})).status, 'quiet');
    }
  }
  // One row without a day among others is named, and is no quiet day.
  const undated = listing(PROFITS, ['2026-05-18', '2026年1—4月份社会消费品零售总额增长1.9%']).replace('2026-12-27', '');
  const gap = await china({pages: [undated], previous: withRecord(FRIDAY), now: MONDAY});
  assert.deepEqual([news(gap).status, news(gap).notes[1]], ['partial', 'Left out, without a readable date: Profits at larger industrial firms.']);
  // Late, and after the close of the Friday that the brief still shows.
  const stale = await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: withRecord(MONDAY), now: TUESDAY, closed: '2026-12-25T07:00:24Z'});
  assert.deepEqual(sources(stale), ['National Bureau of Statistics, Dec 27 (after the close shown; missed by the last brief)']);
});

test('China: a full day is listed whole, and a run short of time still names each release', async () => {
  const titles = ['2026年11月份70个大中城市商品住宅销售价格变动情况', '2026年1—11月份全国房地产市场基本情况', '2026年1—11月份全国固定资产投资基本情况', '2026年1—11月份社会消费品零售总额增长1.0%', '2026年11月份规模以上工业增加值增长4.6%'];
  const rows = titles.map((title, i) => ['2026-12-15', title, 'r' + i]);
  const releases = Object.fromEntries(rows.map(([, , id]) => [id, releasePage('2026/12/15 10:00', '全国房地产开发投资同比下降16.1%。全国固定资产投资（不含农户）同比下降2.7%。同比增长1.0%。同比增长4.6%。')]));
  const request = {rows, releases, previous: withRecord('2026-12-14T08:31:00Z'), now: '2026-12-15T08:31:00Z'};
  const run = await china(request);
  assert.deepEqual(news(run).items.map(({name, text}) => [name, / (rose|fell) /.test(text)]), [['Industrial output', true], ['Retail sales', true], ['Fixed-asset investment', true],
    ['Property development investment', true], ['Home prices in 70 cities', false]]);
  // From the next brief on, nothing more is read.
  assert.ok(!(await china({...request, previous: follow(run, '2026-12-15T08:31:00Z'), now: '2026-12-16T08:31:00Z'})).requested.some(({url}) => url.includes('/202612/')));
  // A page that fails is asked once more. A second failure leaves the release named, without its figure.
  const slow = new Error('timeout of 20000ms exceeded'), page = releases.r3;
  for (const [answers, asked, figure] of [[[page], 1, true], [[slow, page], 2, true], [[slow, slow, page], 2, false]]) {
    const once = await china({...request, rows: [rows[3]], releases: {r3: answers}});
    assert.deepEqual([once.requested.filter(({url}) => url.endsWith('/r3.html')).length, / rose 1\.0% /.test(sentences(once)[0]), failures(once).includes('Retail sales release')], [asked, figure, !figure]);
  }
  const short = await china({...request, edit: code => code.replace('hasTime: () => msLeft() > RETRY_RESERVE_MS', 'hasTime: () => false')});
  assert.ok(!short.requested.some(({url}) => url.includes('/202612/')));
  assert.deepEqual([news(short).items.length, sentences(short).every(text => text.endsWith(': released; see the publisher\'s page for the figures.'))], [5, true]);
});

test('China: a release that proves older than the list is not shown, and its page is read once', async () => {
  // The first list starts at 16:31 on the 28th. The bureau's list gives only the day; the page says 09:30.
  const rows = [['2026-12-28', '2026年11月份70个大中城市商品住宅销售价格变动情况']], releases = {t20261228_1: releasePage('2026/12/28 09:30')};
  const first = await china({rows, releases, previous: before(MONDAY), now: TUESDAY});
  // The record says that no brief has listed it, instead of naming a day on which one did.
  const record = {'Home prices in 70 cities|2026-12-28|November 2026': null};
  assert.deepEqual([news(first).status, news(first).memory.shown, first.requested.filter(({url}) => url.includes('t20261228')).length], ['quiet', record, 1]);
  const second = await china({rows, releases, previous: follow(first, TUESDAY), now: WEDNESDAY});
  assert.deepEqual([news(second).status, news(second).memory.shown, second.requested.filter(({url}) => url.includes('t20261228')).length], ['quiet', record, 0]);
  // Weeks later the bureau's list no longer reaches back so far, and the entry goes too.
  const later = await china({previous: {generatedAt: '2027-02-11T08:31:00.000Z', officialReleases: news(second)}, now: '2027-02-12T08:30:00Z'});
  assert.deepEqual(news(later).memory.shown, {});
});

test('if the step itself breaks, the brief says so and carries the record on', async () => {
  const shown = {'GDP|2026-11-25|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z'};
  const edit = code => code.replace('const clock = {...record, now, gap, close};', "throw new Error('broken');");
  for (const run of [await us({previous: withRecord(DEC23, {shown}), now: DEC24, edit}), await china({previous: withRecord(MONDAY, {shown}), now: TUESDAY, edit})]) {
    assert.deepEqual([news(run).status, news(run).items, news(run).notes, news(run).memory.shown], ['failed', [], ['None listed: this step did not finish.'], shown]);
    assert.equal(failures(run).at(-1), 'Official releases');
  }
});
