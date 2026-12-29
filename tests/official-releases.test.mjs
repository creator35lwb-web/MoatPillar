import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {china, feed, item, listing, refused, us} from './helpers/releases.mjs';

// W77. The official releases since the last brief, from the publishers to the fields the rest of the workflow reads.
const cards = ({data}) => data.headlinesList.map((text, i) => [data.releases[i].from, text]);
const sentences = run => cards(run).map(([, text]) => text);
const sources = run => cards(run).map(([from]) => from);
const line = (cpi, jobs) => [{factKey: 'cpiValue', period: cpi}, {factKey: 'unemploymentValue', period: jobs}];
const lastBrief = (generatedAt, seen, economic = line('Oct 2026', 'Oct 2026')) => ({generatedAt, economic, ...(seen && {newsCoverage: {status: 'quiet', unread: [], also: [], seen}})});
const MODULE = vm.runInNewContext(readFileSync('src/n8n/official-releases.js', 'utf8') + '\nMP_RELEASES');

// 23 December 2026 in the publishers' words, and the briefs around it.
const RELEASED = 'Wed, 23 Dec 2026 08:30:00 EST';
const BEFORE = '2026-12-23T13:02:00.000Z', DEC24 = '2026-12-24T13:01:00.000Z', DEC25 = '2026-12-25T13:01:00.000Z';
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
  const feeds = {BEA: feed(INCOME, GDP), 'Census Bureau': feed(HOMES, DURABLE)};
  const run = await us({feeds, previous: lastBrief(BEFORE), now: DEC24});
  assert.deepEqual(cards(run), [
    ['BEA, Dec 23', 'Real gross domestic product (GDP) increased at an annual rate of 4.3 percent in the third quarter of 2026 (third estimate).'],
    ['BEA, Dec 23', 'Personal income increased $94.3 billion (0.3 percent at a monthly rate) in November; personal consumption expenditures (PCE) increased $89.2 billion (0.4 percent).'],
    ['Census Bureau, Dec 23', 'New orders for manufactured durable goods in November decreased $5.7 billion or 1.6 percent to $340.6 billion.'],
  ]);
  assert.deepEqual(run.data.headlinesLinks, ['https://www.bea.gov/news/2026/gdp-third-estimate', 'https://www.bea.gov/news/2026/personal-income-november-2026', 'https://example.gov/release']);
  assert.deepEqual(run.data.releases.map(({published}) => published), Array(3).fill('2026-12-23T13:30:00.000Z'));
  assert.deepEqual(run.data.releasesAlso, [{name: 'New home sales', url: 'https://example.gov/release'}], 'a fourth is named, not dropped');
  assert.match(run.data.headlines, /^1\. BEA, Dec 23: Real gross/, 'the AI reads the same lines, with their dates');
  assert.deepEqual([run.data.releasesRead.read, run.data.releasesRead.unread], [true, []]);

  // The next brief reads what this one published, and has nothing new.
  const next = await us({feeds, previous: lastBrief(DEC24, run.data.releasesRead.seen), now: DEC25});
  assert.deepEqual([cards(next), next.data.releasesAlso], [[], []]);
  assert.equal(next.data.headlines, 'None: no main official release was found since the last brief. There is no headline key to cite today.');
  // A second run on the same day repeats them: its post is the one that readers keep.
  const again = await us({feeds, previous: lastBrief(DEC24, run.data.releasesRead.seen), now: '2026-12-24T14:30:00Z'});
  assert.deepEqual(cards(again), cards(run));
});

test('US: a policy decision is read from the statement itself, and its companion notice adds no card', async () => {
  const link = 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm', at = '<![CDATA[Wed, 09 Dec 2026 19:00:00 GMT]]>';
  const statement = item({title: 'Federal Reserve issues FOMC statement', link: '<![CDATA[' + link + ']]>', at});
  const companion = item({title: 'Federal Reserve Board announces approval of related discount rate actions', at});
  const minutes = item({title: 'Minutes of the Federal Open Market Committee, October 27-28, 2026', at});
  const request = {feeds: {'Federal Reserve': feed(companion, minutes, statement)}, previous: lastBrief('2026-12-09T13:01:00Z'), now: '2026-12-10T13:01:00Z'};
  const page = '<p>In support of its goals, the Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent. In considering…</p>';
  assert.deepEqual(cards(await us({...request, pages: {[link]: page}})), [
    ['Federal Reserve, Dec 9', 'The Federal Open Market Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent.'],
    ['Federal Reserve, Dec 9', 'Minutes of the Federal Open Market Committee, October 27-28, 2026.'],
  ]);
  // Without the page the release is still named, and no decision is guessed.
  for (const answer of [refused, '<p>Page not found</p>']) {
    const run = await us({...request, pages: {[link]: answer}});
    assert.equal(sentences(run)[0], 'Federal Reserve issues FOMC statement.');
    assert.ok(run.data._health.failed.some(({source}) => source === 'Fed policy decision release'));
  }
});

test('US: the national GDP release is found under every title it has had; the state and county ones are left out', async () => {
  const titles = [['GDP (Advance Estimate), 3rd Quarter 2026', 1], ['GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026', 1],
    ['Gross Domestic Product, 3rd Quarter 2025 (Initial Estimate) and Corporate Profits (Preliminary)', 1],
    ['GDP by County and Personal Income by County, 2025', 0], ['Gross Domestic Product by State and Personal Income by State, 3rd Quarter 2025', 0], ['Gross Domestic Product for Guam, 2022', 0]];
  for (const [title, count] of titles) {
    const run = await us({feeds: {BEA: feed(item({title, text: '<p>Real GDP increased.</p>', at: RELEASED}))}, previous: lastBrief(BEFORE), now: DEC24});
    assert.equal(run.data.headlinesCount, count, title);
  }
  const text = '<p>Real GDP in the U.S. economy increased 2.1 percent, according to the advance estimate released today by the U.S. Bureau of Economic Analysis. More follows.</p>';
  const run = await us({feeds: {BEA: feed(item({title: titles[0][0], text, at: RELEASED}))}, previous: lastBrief(BEFORE), now: DEC24});
  assert.deepEqual(sentences(run), ['Real GDP in the U.S. economy increased 2.1 percent (advance estimate).']);
});

test('US: a time without a zone is not trusted, and a release stamped after the run waits for the next brief', async () => {
  const stamped = at => us({feeds: {BEA: feed(INCOME.replace(RELEASED, at))}, previous: lastBrief(BEFORE), now: DEC24});
  assert.equal((await stamped('Wed, 23 Dec 2026 23:30:00')).data.headlinesCount, 0, 'new in every zone, and still not used');
  assert.equal((await stamped('Wed, 23 Dec 2026 08:30:00 -0500')).data.releases[0].published, '2026-12-23T13:30:00.000Z');
  const early = await stamped('Thu, 24 Dec 2026 08:30:00 EST');
  assert.equal(early.data.headlinesCount, 0);
  const next = await us({feeds: {BEA: feed(INCOME.replace(RELEASED, 'Thu, 24 Dec 2026 08:30:00 EST'))}, previous: lastBrief(DEC24, early.data.releasesRead.seen), now: DEC25});
  assert.deepEqual(sources(next), ['BEA, Dec 24']);
});

test('US: a publisher that could not be read is named, and its release follows in the next brief, marked as missed', async () => {
  const census = {'Census Bureau': feed(DURABLE)};
  for (const failure of [refused, '<!doctype html><title>Before you continue</title>', '']) {
    const first = await us({feeds: {BEA: failure, ...census}, previous: lastBrief(BEFORE, {}), now: DEC24});
    assert.deepEqual([sources(first), first.data.releasesRead.unread, first.data.releasesRead.read], [['Census Bureau, Dec 23'], ['BEA'], true]);
    const next = await us({feeds: {BEA: feed(INCOME), ...census}, previous: lastBrief(DEC24, first.data.releasesRead.seen), now: DEC25});
    assert.deepEqual(sources(next), ['BEA, Dec 23 (missed by the last brief)']);
  }
  const other = {'Retail sales|November 2026': '2026-12-18'};
  const late = await us({feeds: {BEA: feed(INCOME)}, previous: lastBrief('2027-01-02T13:01:00Z', other), now: '2027-01-03T13:01:00Z'});
  assert.equal(late.data.headlinesCount, 0, 'after ten days it is no longer news');
  // A brief whose news step broke published an empty list. The next one repeats nothing.
  const broken = await us({feeds: {BEA: feed(INCOME)}, previous: lastBrief(DEC24, {}), now: DEC25});
  assert.deepEqual([broken.data.headlinesCount, Object.keys(broken.data.releasesRead.seen).length > 0], [0, true]);
});

test('a release that came after the reported close says so', () => {
  // In summer 8:30 in New York is 20:30 in Malaysia: half an hour before the brief, and after the close it reports.
  const [event] = MODULE.feedEvents('BEA', feed(GDP.replace(RELEASED, 'Thu, 30 Jul 2026 08:30:00 EDT')));
  const note = close => MODULE.choose([{...event}], {order: [], previous: {generatedAt: '2026-07-29T13:01:00Z'}, now: Date.parse('2026-07-30T13:01:00Z'), gap: 0, close}).fresh[0].note;
  assert.equal(note(Date.parse('2026-07-29T20:00:00Z')), ' (after the close shown)');
  assert.equal(note(Date.parse('2026-07-30T12:00:00Z') + 86400000), '');
  assert.equal(note(Number.NaN), '', 'without a known close nothing is claimed');
});

test('the day of a brief is its day in Malaysia', () => {
  const [event] = MODULE.feedEvents('BEA', feed(INCOME));
  const {seen} = MODULE.choose([event], {order: [], previous: {generatedAt: BEFORE}, now: Date.parse('2026-12-23T16:30:00Z'), gap: 0, close: Number.NaN});
  assert.equal(seen[event.key], '2026-12-24');
});

test('US: one release at two addresses is one card, a figure revised later is not news, and a new estimate is', async () => {
  const run = await us({feeds: {'Census Bureau': feed(HOMES, HOMES.replace('gov/release', 'gov/copy'))}, previous: lastBrief(BEFORE), now: DEC24});
  assert.deepEqual([sentences(run), run.data.releasesAlso.length], [['Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 562,000. '
    + 'This is 11.1 percent (+/- 11.5%) below the revised October 2026 estimate of 632,000.'], 0], 'without the footnote marks and the table');
  const corrected = feed(HOMES.replace('562,000', '570,000').replace('Wed, 23 Dec', 'Thu, 24 Dec'));
  assert.equal((await us({feeds: {'Census Bureau': corrected}, previous: lastBrief(DEC24, run.data.releasesRead.seen), now: DEC25})).data.headlinesCount, 0);
  const second = {'GDP|GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026': '2026-12-01'};
  assert.match(sentences(await us({feeds: {BEA: feed(GDP)}, previous: lastBrief(BEFORE, second), now: DEC24}))[0], /\(third estimate\)\.$/);
});

const askedOfFred = ({requested}) => requested.map(({url}) => /\/fred\/series\?series_id=(\w+)/.exec(url)?.[1]).filter(Boolean);
const UPDATED = {CPIAUCSL: '2026-12-10 08:03:12-06', UNRATE: '2026-12-04 07:50:09-06'};

test('US: a new month of the labour department\'s figures is a release, dated by FRED\'s own update', async () => {
  const run = await us({cpi: '2026-11', updated: UPDATED, previous: lastBrief('2026-12-10T13:01:00Z'), now: '2026-12-11T13:01:00Z'});
  assert.deepEqual(cards(run), [['BLS, Dec 10', 'Consumer prices (CPI): the Nov 2026 figure is out, shown under Economy.']]);
  assert.deepEqual(askedOfFred(run), ['CPIAUCSL'], 'asked only for the month that is new');
  const {seen} = run.data.releasesRead, november = line('Nov 2026', 'Oct 2026');
  const again = await us({cpi: '2026-11', updated: UPDATED, previous: lastBrief('2026-12-11T13:01:00Z', seen, november), now: '2026-12-11T14:30:00Z'});
  assert.deepEqual(cards(again), cards(run), 'a second run on the same day shows it again');
  const next = await us({cpi: '2026-11', updated: UPDATED, previous: lastBrief('2026-12-11T13:01:00Z', seen, november), now: '2026-12-12T13:01:00Z'});
  assert.deepEqual([cards(next), askedOfFred(next)], [[], []]);
  // A figure that was missing for a day, weeks later, does not make its month new again.
  const back = await us({cpi: '2026-11', updated: UPDATED, previous: lastBrief('2027-01-06T13:01:00Z', seen, []), now: '2027-01-07T13:01:00Z'});
  assert.deepEqual([cards(back), askedOfFred(back)], [[], []]);
});

test('US: a labour release that cannot be dated is not shown, and is tried again', async () => {
  const months = {'Consumer prices (CPI)|Oct 2026': '2026-11-13', 'Unemployment|Oct 2026': '2026-11-07'};
  for (const stamp of [undefined, 'not a time']) {
    const first = await us({cpi: '2026-11', updated: {CPIAUCSL: stamp}, previous: lastBrief('2026-12-10T13:01:00Z', months), now: '2026-12-11T13:01:00Z'});
    assert.deepEqual([cards(first), first.data.releasesRead.unread], [[], ['BLS']]);
    const next = await us({cpi: '2026-11', updated: UPDATED, previous: lastBrief('2026-12-11T13:01:00Z', first.data.releasesRead.seen, line('Nov 2026', 'Oct 2026')), now: '2026-12-12T13:01:00Z'});
    assert.deepEqual(sources(next), ['BLS, Dec 10 (missed by the last brief)']);
  }
  // One figure missing: the department counts as not read, and the other figure's release is still shown.
  const half = await us({cpi: '2026-11', jobs: null, updated: UPDATED, previous: lastBrief('2026-12-10T13:01:00Z', months), now: '2026-12-11T13:01:00Z'});
  assert.deepEqual([sources(half), half.data.releasesRead.unread], [['BLS, Dec 10'], ['BLS']]);
  assert.ok(half.data._health.failed.some(({source}) => source === 'BLS Unemployment'));
  // Both missing, or no last brief to compare with.
  for (const request of [{cpi: null, jobs: null, previous: lastBrief(BEFORE)}, {previous: refused}]) {
    assert.deepEqual((await us({...request, now: DEC24})).data.releasesRead.unread, ['BLS']);
  }
});

const PROFITS = ['2026-12-27', '2026年1—11月份全国规模以上工业企业利润增长14.8%'];

test('the first brief of this kind starts from the one before it, and without any, from the day before', async () => {
  const income = {BEA: feed(INCOME)};
  assert.equal((await us({feeds: income, previous: lastBrief('2026-12-23T14:00:00Z'), now: DEC24})).data.headlinesCount, 0, 'released before the last brief');
  assert.equal((await us({feeds: income, previous: refused, now: DEC24})).data.headlinesCount, 1);
  assert.equal((await us({feeds: income, previous: refused, now: DEC25})).data.headlinesCount, 0);
  // Monday's China brief follows Friday's.
  assert.equal((await china({pages: [listing(PROFITS)], previous: refused, now: '2026-12-28T08:31:00Z'})).data.headlinesCount, 1);
  assert.equal((await china({pages: [listing(PROFITS)], previous: refused, now: '2026-12-29T08:31:00Z'})).data.headlinesCount, 0);
});

const DEC15 = {previous: lastBrief('2026-12-14T08:31:00Z'), now: '2026-12-15T08:31:00Z'};

test('China: the bureau\'s titles become fixed English sentences with their figure and period', async () => {
  const cases = [
    ['2026年1—11月份全国规模以上工业企业利润增长14.8%', 'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.'],
    ['2026年11月份规模以上工业增加值增长4.6%', 'Industrial output rose 4.6% from a year earlier in November 2026.'],
    ['2026年1—11月份社会消费品零售总额增长1%', 'Retail sales rose 1.0% from a year earlier in January–November 2026.'],
    ['2025年12月份社会消费品零售总额下降0.9%', 'Retail sales fell 0.9% from a year earlier in December 2025.'],
    ['2026年1—2月份全国固定资产投资同比增长1.8%', 'Fixed-asset investment rose 1.8% from a year earlier in January–February 2026.'],
    ['2026年三季度全国规模以上工业产能利用率为73.1%', 'Industrial firms used 73.1% of their capacity in the third quarter of 2026.'],
    ['2026年11月份70个大中城市商品住宅销售价格变动情况', 'Home prices in 70 cities, November 2026: released.'],
  ];
  for (const [title, sentence] of cases) {
    const run = await china({pages: [listing(['2026-12-15', title])], ...DEC15});
    assert.deepEqual(cards(run), [['National Bureau of Statistics, Dec 15', sentence]], title);
    assert.deepEqual(run.data.headlinesLinks, ['https://www.stats.gov.cn/sj/zxfb/202612/t20261215_1.html']);
  }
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
    const request = {pages: [listing(['2026-12-15', title])], ...DEC15};
    assert.deepEqual(sentences(await china({...request, releases: {t20261215_1: '<div><p>' + page + '</p></div>'}})), [sentence]);
    // The last page states the change of another figure, in the next sentence.
    for (const answer of [refused, '<p>页面维护中</p>', '<p>' + page.slice(0, page.indexOf('亿元') + 2) + '。其中，民间投资同比下降 9.9% 。</p>']) {
      const run = await china({...request, releases: {t20261215_1: answer}});
      assert.deepEqual(sentences(run), [name + ': released. Its figure could not be read for this brief.']);
      assert.equal(run.data._health.failed.filter(({source}) => source.endsWith(' release')).length, 1);
    }
  }
});

test('China: prices and the PMI are the brief\'s own figures, and only for the month the title names', async () => {
  const pmi = ['2026-12-09', '2026年11月中国采购经理指数运行情况', 'pmi'];
  const releases = {pmi: '<p>制造业采购经理指数（PMI）为49.4%，比上月上升0.1个百分点。</p><p>非制造业商务活动指数为49.7%。</p>'};
  const request = {releases, previous: lastBrief('2026-12-08T01:00:00Z'), now: '2026-12-09T08:31:00Z'};
  const run = await china({...request, pages: [listing(['2026-12-09', '2026年11月份居民消费价格同比上涨0.6%', 'cpi'], ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨5.3%', 'ppi'],
    ['2026-12-08', '2026年10月份工业生产者出厂价格同比上涨5.7%', 'old'], pmi)]});
  assert.deepEqual(sentences(run), ['Consumer prices (CPI) rose 0.6% from a year earlier in November 2026.', 'Factory-gate prices (PPI) rose 5.3% from a year earlier in November 2026.',
    'Factory-gate prices (PPI), October 2026: released. Its figure could not be read for this brief.'], 'October never carries November\'s figure');
  assert.deepEqual(run.data.releasesAlso.map(({name}) => name), ['Manufacturing PMI']);
  assert.deepEqual(sentences(await china({...request, pages: [listing(pmi)]})),
    ['The manufacturing PMI was 49.4 in November 2026, the non-manufacturing index 49.7. Above 50 means growth on the month before.']);
});

test('China: a weekend release appears once, in Monday\'s brief, and the rest of the list is left out', async () => {
  const pages = [listing(['2026-12-28', '2026年12月中旬流通领域重要生产资料市场价格变动情况'], PROFITS, ['2026-12-25', '2025年经济发展新动能指数增长12.5%'],
    ['2026-12-25', '11月份国民经济延续稳中有进发展态势'], ['2026-12-25', '2026年前三季度居民收入和消费支出情况'])];
  const monday = await china({pages, previous: lastBrief('2026-12-25T01:00:00Z'), now: '2026-12-28T08:31:00Z'});
  assert.deepEqual(cards(monday), [['National Bureau of Statistics, Dec 27', 'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.']]);
  // Pushed to the list's second page, it is still found.
  const second = await china({pages: [listing(['2026-12-28', '2026年12月中旬流通领域重要生产资料市场价格变动情况']), ...pages], previous: lastBrief('2026-12-25T01:00:00Z'), now: '2026-12-28T08:31:00Z'});
  assert.deepEqual(cards(second), cards(monday));
  const tuesday = await china({pages, previous: lastBrief('2026-12-28T08:31:00Z', monday.data.releasesRead.seen), now: '2026-12-29T08:31:00Z'});
  assert.deepEqual([cards(tuesday), tuesday.data.releasesRead.read], [[], true]);
  const unread = await china({pages: [refused], previous: lastBrief('2026-12-25T01:00:00Z'), now: '2026-12-28T08:31:00Z'});
  assert.deepEqual([cards(unread), unread.data.releasesRead.read, unread.data.releasesRead.unread], [[], false, ['National Bureau of Statistics']]);
  assert.equal(unread.data.headlines, 'None: the official publishers could not be read. There is no headline key to cite today.');
});

test('China: on a full day the main three are shown and the others are named, without reading their pages', async () => {
  const titles = ['2026年11月份70个大中城市商品住宅销售价格变动情况', '2026年1—11月份全国房地产市场基本情况', '2026年1—2月份全国固定资产投资同比增长1.8%', '2026年11月份社会消费品零售总额增长1.3%', '2026年11月份规模以上工业增加值增长4.6%'];
  const run = await china({pages: [listing(...titles.map(title => ['2026-12-15', title]))], ...DEC15});
  assert.deepEqual(run.data.releases.map(({name}) => name), ['Industrial output', 'Retail sales', 'Fixed-asset investment']);
  assert.deepEqual(run.data.releasesAlso.map(({name}) => name), ['Property development investment', 'Home prices in 70 cities']);
  assert.ok(!run.requested.some(({url}) => url.includes('/202612/')));
});

test('a run short of time names the release without reading its page', async () => {
  const request = async ({url}) => {
    assert.match(url, /latest-cn\.json$/);
    return '{}';
  };
  const rows = [{url: 'https://www.stats.gov.cn/x', title: '2026年1—11月份全国固定资产投资基本情况', date: '2026-12-15'}, {url: 'https://www.stats.gov.cn/y', title: '没有日期的一行'}];
  const out = await MODULE.gather('CN', {request, fail: assert.fail, hasTime: () => false, now: Date.parse(DEC15.now), brief: {}, listing: rows});
  assert.deepEqual(Array.from(out.headlinesList), ['Fixed-asset investment, January–November 2026: released. Its figure could not be read for this brief.']);
});
