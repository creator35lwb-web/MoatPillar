import test from 'node:test';
import assert from 'node:assert/strict';
import {runFetch} from './helpers/fetch-node.mjs';
import {fedChanges, lastBrief, publishers} from './helpers/publishers.mjs';
import {beaOwnPage, briefOf, china, feed, follow, item, laborSeries, listing, planned, refused, releasePage, us} from './helpers/releases.mjs';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';

// W77. Official releases since the last brief, from the publishers to the field that the post, the page and the next
// brief read. Every run below is the real fetch code; a brief after another reads what that one published.
const news = ({data}) => data.officialReleases;
const cards = run => news(run).items.map(({from, text}) => [from, text]);
const names = run => news(run).items.map(({name}) => name);
const sources = run => news(run).items.map(({from}) => from);
const sentences = run => news(run).items.map(({text}) => text);
const failures = ({data}) => data._health.failed.map(({source}) => source);
// The last brief: `withRecord` as published since W77, `before` as published until then.
const withRecord = (generatedAt, {since = '2026-11-01T13:00:00.000Z', shown = {}, months = {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'}, ...more} = {}) =>
  ({generatedAt, officialReleases: {status: 'quiet', checked: [], notes: [], items: [], memory: {since, shown, months, ...more}}});
const before = (generatedAt, cpi = 'Oct 2026', jobs = 'Oct 2026') =>
  ({generatedAt, economic: [{factKey: 'gdpValue', period: 'Jul 2026'}, {factKey: 'cpiValue', period: cpi}, {factKey: 'unemploymentValue', period: jobs}]});

// 23 December 2026, with made-up figures in the publishers' own form, and the briefs around it.
const RELEASED = 'Wed, 23 Dec 2026 08:30:00 EST';
const DEC23 = '2026-12-23T13:02:00.000Z', DEC24 = '2026-12-24T13:01:00.000Z', DEC25 = '2026-12-25T13:01:00.000Z', DEC26 = '2026-12-26T13:01:00.000Z';
const INCOME = {title: 'Personal Income and Outlays, November 2026', released: 'December 23, 2026', path: '/news/2026/personal-income-and-outlays-november-2026', tiles: [['November 2026', '+0.4%'], ['October 2026', '+0.8%']],
  text: 'Personal income increased $90.0 billion (0.4 percent at a monthly rate) in November, according to estimates released today by the U.S. Bureau of Economic Analysis (BEA). '
    + 'Disposable personal income (DPI)—personal income less personal current taxes—increased $80.0 billion (0.4 percent), and personal consumption expenditures (PCE) increased $70.5 billion (0.3 percent).'};
const GDP = {title: 'GDP (Third Estimate), Industries, Corporate Profits, State GDP, and State Personal Income, 3rd Quarter 2026', released: 'December 23, 2026',
  path: '/news/2026/gdp-third-estimate-3rd-quarter-2026', tiles: [['Q3 2026 (3rd)', '+3.1%'], ['Q2 2026', '+2.2%']],
  text: 'Real gross domestic product (GDP) increased at an annual rate of 3.1 percent in the third quarter of 2026 (July, August, and September), according to the third estimate released today '
    + 'by the U.S. Bureau of Economic Analysis (BEA). In the second quarter, real GDP increased 2.2 percent.'};
const DURABLE = item({title: "Advance Monthly Manufacturers' Shipments, Inventories, and Orders", at: RELEASED,
  text: 'New orders for manufactured durable goods in November decreased $5.0 billion or 1.5 percent to $330.0 billion.<p><br>November 2026: -1.5° % Change<br>October 2026 (r): +0.2° % Change<br></p>'});
const HOMES = item({title: 'New Home Sales', at: 'Wed, 23 Dec 2026 10:00:00 EST',
  text: 'Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 600,000.  This is 4.0 percent (+/- 11.5%)* below the revised October 2026 estimate of 625,000.'
    + '<p><br>November 2026: -4.0* % Change<br></p>'});
const NOTHING_NEW = 'None. Checked: Federal Reserve, BEA, Census Bureau, BLS.', NONE_FOUND = 'None found. Checked: Federal Reserve, BEA, Census Bureau, BLS.';
const LEFT_OUT = 'Left out, without a readable date or period: ', CENSUS_NOTE = 'Census Bureau links open the newest release.';

test('US: each release is quoted in its publisher\'s words, dated, linked and shown in one brief only', async () => {
  const given = {gdp: GDP, income: INCOME, census: [HOMES, DURABLE]};
  const run = await us({...given, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(cards(run), [
    ['BEA, Dec 23', 'Real gross domestic product (GDP) increased at an annual rate of 3.1 percent in the third quarter of 2026 (third estimate).'],
    ['BEA, Dec 23', 'Personal income increased $90.0 billion (0.4 percent at a monthly rate) in November; personal consumption expenditures (PCE) increased $70.5 billion (0.3 percent).'],
    ['Census Bureau, Dec 23', 'New orders for manufactured durable goods in November decreased $5.0 billion or 1.5 percent to $330.0 billion.'],
    ['Census Bureau, Dec 23', 'Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 600,000. This is 4.0 percent (+/- 11.5%) below the revised October 2026 estimate of 625,000.'],
  ]);
  assert.deepEqual(news(run).items.map(({name, period}) => [name, period]), [['GDP', '3rd Quarter 2026, third estimate'], ['Personal income and spending', 'November 2026'],
    ['Durable goods orders', 'November 2026'], ['New home sales', 'November 2026']]);
  assert.deepEqual(news(run).items.map(({url}) => url).slice(0, 2), ['https://www.bea.gov/news/2026/gdp-third-estimate-3rd-quarter-2026', 'https://www.bea.gov/news/2026/personal-income-and-outlays-november-2026']);
  assert.deepEqual(news(run).items.map(({published}) => published), ['2026-12-23T13:30:00.000Z', '2026-12-23T13:30:00.000Z', '2026-12-23T13:30:00.000Z', '2026-12-23T15:00:00.000Z']);
  assert.deepEqual([news(run).status, news(run).gaps, news(run).pending, news(run).notes], ['delivered', [], {}, [CENSUS_NOTE]]);
  // The next brief reads what this one published, and has nothing new.
  const next = await us({...given, previous: follow(run, DEC24), now: DEC25}), days = {[DEC24]: [], [DEC25]: []};
  assert.deepEqual(news(next), {status: 'quiet', checked: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS'], gaps: [], pending: {}, notes: [NOTHING_NEW], items: [], memory: {...news(run).memory, days}});
  assert.ok(!next.asked.some(url => url.includes('bea.gov/news/')), 'a release that was listed needs no second look');
  // A second run on the same day repeats the list: its post is the one that readers keep.
  const again = await us({...given, previous: follow(run, DEC24), now: '2026-12-24T14:30:00Z'});
  assert.deepEqual(cards(again), cards(run));
  assert.deepEqual(news(again).memory.shown, news(run).memory.shown, 'the time of the first listing stays');
});

test('US: a policy decision is read from the statement itself, and its companion notice adds no card', async () => {
  const address = letter => 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209' + letter + '.htm', at = '<![CDATA[Wed, 09 Dec 2026 19:00:00 GMT]]>';
  const statement = item({title: 'Federal Reserve issues FOMC statement', link: '<![CDATA[' + address('a') + ']]>', at});
  const companion = item({title: 'Federal Reserve Board announces approval of related discount rate actions', at, link: address('a1')});
  const minutes = item({title: 'Minutes of the Federal Open Market Committee, October 27-28, 2026', at, link: address('b')});
  const request = {fed: [companion, minutes, statement], previous: withRecord('2026-12-09T13:01:00Z'), now: '2026-12-10T13:01:00Z'};
  const pageOf = day => '<p class="article__time">' + day + '</p><h3 class="title">Federal Reserve issues FOMC statement</h3><p>For release at 2:00 p.m. EST</p>'
    + '<p>In support of its goals, the Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent. In considering…</p>';
  const run = await us({...request, statement: pageOf('December 09, 2026')});
  assert.deepEqual(cards(run), [
    ['Federal Reserve, Dec 9', 'The Federal Open Market Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent.'],
    ['Federal Reserve, Dec 9', 'Minutes of the Federal Open Market Committee, October 27-28, 2026.'],
  ]);
  assert.deepEqual(run.asked.filter(url => url.includes('/pressreleases/')), [address('a')], 'only the new statement is read');
  // Without the page of that day the release is still named, and no decision is guessed.
  for (const answer of [refused, '<p>Page not found</p>', pageOf('October 28, 2026'), pageOf('December 09, 2025'), pageOf(''), '<p>December 09, 2026</p><h3>Federal Reserve issues FOMC statement</h3><p>In support of its goals…</p>']) {
    const unread = await us({...request, statement: answer});
    assert.equal(sentences(unread)[0], 'Federal Reserve issues FOMC statement.');
    assert.ok(failures(unread).includes('Fed policy decision release'));
  }
});

test('US: the national GDP release is found under every title it has had, and another release on its page is none', async () => {
  const titles = [['GDP (Advance Estimate), 3rd Quarter 2026', '3rd Quarter 2026, advance estimate'], ['GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026', '3rd Quarter 2026, second estimate'],
    ['Gross Domestic Product, 3rd Quarter 2026 (Initial Estimate) and Corporate Profits (Preliminary)', '3rd Quarter 2026, initial estimate'],
    ['GDP by County and Personal Income by County, 2025'], ['Gross Domestic Product by State and Personal Income by State, 3rd Quarter 2025'], ['Gross Domestic Product for Guam, 2022']];
  for (const [title, period] of titles) {
    const run = await us({gdp: {...GDP, title, text: 'Real GDP increased.'}, previous: withRecord(DEC23), now: DEC24});
    assert.deepEqual([news(run).items.map(release => release.period), news(run).notes.at(-1)], period ? [[period], undefined] : [[], 'Not read: BEA (GDP).'], title);
  }
  const year = await us({gdp: {...GDP, title: 'GDP (Advance Estimate), 4th Quarter and Year 2025', released: 'February 20, 2026', text: ''},
    previous: withRecord('2026-02-20T13:01:00Z', {since: '2026-01-01T13:00:00.000Z'}), now: '2026-02-21T13:01:00Z'});
  assert.deepEqual(news(year).items.map(({period}) => period), ['4th Quarter and Year 2025, advance estimate']);
});

// L's W90: a right title proves nothing about the words below it.
test('US: words that are not about the release are left out, and it is listed without them', async () => {
  const bare = about => about + ': released; see the publisher\'s page for the figures.', given = {gdp: GDP, income: INCOME};
  const said = async (page, text, more) => sentences(await us({...given, [page]: {...given[page], text, ...more}, previous: withRecord(DEC23), now: DEC24}))[page === 'gdp' ? 0 : 1];
  // The other statistic, other places, another period or estimate, another rate than the one beside it, and no rate.
  const foreign = {
    gdp: [INCOME.text, 'Real gross domestic product (GDP) increased in 2,131 counties, decreased in 947 counties, and was unchanged in 37 counties in 2025.', 'Real gross domestic product (GDP) for Guam increased 5.1 percent in 2022.',
      'Guam: ' + GDP.text, GDP.text.replace('third quarter', 'second quarter'), GDP.text.replace('third quarter of 2026', 'second quarter'), GDP.text.replace('of 2026', 'of 2025'), GDP.text.replace('third estimate', 'second estimate'), GDP.text.split('third estimate')[0] + 'second estimate.',
      GDP.text.replace('3.1 percent', '2.6 percent'), GDP.text.replace('increased at', 'decreased at'), 'Real GDP increased.', ''],
    income: [GDP.text, 'Personal income increased 6.0 percent in the metropolitan portion of the United States and 4.7 percent in the nonmetropolitan portion.', 'Personal income, in current dollars, increased in 49 states in November.',
      'Personal income increased 0.4 percent in 2026.', 'Personal income increased 0.4 percent in November in Texas.', INCOME.text.replace('in November', 'in October'), INCOME.text.replace('in November', 'in November 2025'), INCOME.text.replace('0.4 percent at', '0.2 percent at'), INCOME.text.replace('increased $90.0', 'decreased $90.0')],
  };
  const about = {gdp: 'GDP, 3rd Quarter 2026, third estimate', income: 'Personal income and spending, November 2026'};
  for (const [page, texts] of Object.entries(foreign)) for (const text of texts) assert.equal(await said(page, text), bare(about[page]), text);
  // The publisher's own forms, word for word.
  const PCE = '; personal consumption expenditures (PCE) increased $70.5 billion (0.3 percent).', DROP = 'Personal income decreased less than $0.1 billion (less than 0.1 percent at a monthly rate) in November';
  for (const [page, text, words, tile] of [
    ['gdp', 'Real gross domestic product increased at an annual rate of 3.1 percent in the third quarter.', 'Real gross domestic product increased at an annual rate of 3.1 percent in the third quarter.'],
    ['gdp', GDP.text.replace('(GDP)', '(<b>GDP</b>)').replace('increased at', 'decreased at'), 'Real gross domestic product (GDP) decreased at an annual rate of 3.1 percent in the third quarter of 2026 (third estimate).', '-3.1%'],
    ['gdp', GDP.text.replace('3.1 percent', '2.6 percent'), 'Real gross domestic product (GDP) increased at an annual rate of 2.6 percent in the third quarter of 2026 (third estimate).', 'n/a'],
    ['income', 'Personal income increased 0.4 percent in November.', 'Personal income increased 0.4 percent in November.'],
    ['income', INCOME.text.replace('in November', 'in November 2026'), 'Personal income increased $90.0 billion (0.4 percent at a monthly rate) in November 2026' + PCE],
    ['income', DROP + '.', DROP + '.', '-0.0%'], ['income', DROP + '.', bare(about.income), '+0.4%'],
    // The second figure is for the same month, or for one that the words name.
    ['income', INCOME.text.replace('Disposable', 'In October, disposable'), 'Personal income increased $90.0 billion (0.4 percent at a monthly rate) in November.'],
  ]) assert.equal(await said(page, text, tile && {tiles: [['Newest', tile]]}), words, text);
  // Each quarter goes by its own name.
  for (const [ordinal, name, released, now] of [['1st', 'first', 'April 29, 2026', '2026-04-30'], ['2nd', 'second', 'July 30, 2026', '2026-07-31'], ['3rd', 'third', 'October 29, 2026', '2026-10-30'], ['4th', 'fourth', 'January 28, 2027', '2027-01-29']]) {
    const year = ordinal === '4th' ? ' and Year 2026' : ' 2026', text = 'Real GDP increased at an annual rate of 3.1 percent in the ' + name + ' quarter of 2026.';
    const run = await us({gdp: {...GDP, title: 'GDP (Advance Estimate), ' + ordinal + ' Quarter' + year, released, text}, previous: withRecord(released + ' 12:00 UTC', {since: '2026-01-01T13:00:00.000Z'}), now: now + 'T13:01:00Z'});
    assert.equal(news(run).items.find(release => release.name === 'GDP').text, text);
  }
});

test('US: the Census Bureau\'s words stand under the statistic and the month that they name', async () => {
  const summaries = [['Retail sales', 'Advance Monthly Sales for Retail and Food Services', 'U.S. retail and food services sales for November 2026 were $700.0 billion, virtually unchanged (+/-0.4 percent) from the previous month.'],
    ['Trade in goods and services', 'U.S. International Trade in Goods and Services', 'The nation\'s international trade deficit in goods and services increased to $90.0 billion in November from $80.0 billion in October (revised), as imports increased more than exports.'],
    ['Durable goods orders', 'Advance Monthly Manufacturers\' Shipments, Inventories, and Orders', 'New orders for manufactured durable goods in November decreased $5.0 billion or 1.6 percent to $300.0 billion.'],
    ['Housing starts', 'New Residential Construction', 'Privately-owned housing starts in November 2026 were at a seasonally adjusted annual rate of 1,200,000.'],
    ['New home sales', 'New Home Sales', 'Sales of new single-family houses in November 2026 were at a seasonally adjusted annual rate of 600,000.'],
    ['Trade in goods, advance figure', 'Advance U.S. International Trade in Goods', 'The advance international trade deficit in goods increased to $100.0 billion in November from $90.0 billion in October as exports decreased and imports increased.']];
  const listed = async wordsOf => Object.fromEntries(news(await us({census: summaries.map(([name, title], i) => item({title, at: RELEASED, text: wordsOf(i) + '<p><br>November 2026: 1.0% Change<br></p>'})),
    previous: withRecord(DEC23), now: DEC24})).items.map(({name, text}) => [name, text]));
  const with_ = change => Object.fromEntries(summaries.map(([name], i) => [name, change(i)])), bare = i => summaries[i][0] + ', November 2026: released; see the publisher\'s page for the figures.';
  assert.deepEqual(await listed(i => summaries[i][2]), with_(i => summaries[i][2]));
  for (const change of [words => words.replace('deficit', 'surplus'), words => words.replace("nation's", 'nation’s').replace('U.S. retail', 'Advance estimates of U.S. retail')]) {
    assert.deepEqual(await listed(i => change(summaries[i][2])), with_(i => change(summaries[i][2])), change.toString());
  }
  // The words of every other statistic, its own words on another month, or on that one first, and the same for a territory.
  for (let shift = 1; shift < summaries.length; shift++) assert.deepEqual(await listed(i => summaries[(i + shift) % summaries.length][2]), with_(bare), 'shift ' + shift);
  for (const change of [words => words.replace('November', 'September'), words => words.replace(/November(?: 2026)?/, 'November 2025'),
    words => words.replace('November', 'October').replace(/\.$/, ', against November 2026.'), words => 'Puerto Rico: ' + words]) {
    assert.deepEqual(await listed(i => change(summaries[i][2])), with_(bare), change.toString());
  }
  assert.deepEqual(await listed(i => summaries[i][2].replace(/November(?: 2026)?/, 'November 2026')), with_(i => summaries[i][2].replace(/November(?: 2026)?/, 'November 2026')));
  // Nor is a text far longer than any of theirs quoted, also when it is about the release.
  assert.deepEqual(await listed(i => summaries[i][2] + ' And more.'.repeat(90)), with_(bare));
});

// L's W89: one of the BEA's two pages proves nothing about the other.
test('US: the BEA\'s two pages are read, judged and named one by one', async () => {
  const given = {gdp: GDP, income: INCOME}, on = (change, more) => us({...given, ...change, previous: withRecord(DEC23), now: DEC24, ...more});
  const titles = {gdp: 'GDP', income: 'Personal income and spending'}, parts = {gdp: 'GDP', income: 'personal income'};
  for (const [page, other] of [['gdp', 'income'], ['income', 'gdp']]) {
    // Refused, no page, nothing at all, no day, another form of the day, no period, a period that is not over, and the page
    // of the other statistic.
    const answers = [refused, '<!doctype html><title>Before you continue</title>', '', ...['soon', '23 December 2026', 'Smarch 23, 2026'].map(released => ({...given[page], released, next: 'January 28, 2027'})),
      {...given[page], title: given[page].title.replace(/(?:November|3rd Quarter) 2026/, 'data tables')}, {...given[page], title: given[page].title.replace('2026', '2027')}, given[other]];
    for (const answer of answers) {
      const run = await on({[page]: answer}), report = news(run), what = page + ': ' + JSON.stringify(answer).slice(0, 90);
      assert.deepEqual([names(run), report.status, report.checked, report.gaps, report.pending, report.notes], [[titles[other]], 'delivered', ['Federal Reserve', 'BEA (' + parts[other] + ')', 'Census Bureau', 'BLS'],
        ['BEA (' + parts[page] + ')'], page === 'gdp' ? {gdp: 'unread'} : {}, ['Not read: BEA (' + parts[page] + ').']], what);
      // Nothing is on record for it, so the next brief has it, and no brief after that.
      const next = await us({...given, previous: follow(run, DEC24), now: DEC25});
      assert.deepEqual([names(next), sources(next), news(next).pending], [[titles[page]], ['BEA, Dec 23 (missed by the last brief)'], {}], what);
      assert.equal(news(await us({...given, previous: follow(next, DEC25), now: DEC26})).status, 'quiet', what);
    }
  }
  // Both, and then everything else as well.
  const both = await on({gdp: refused, income: refused});
  assert.deepEqual([news(both).status, news(both).gaps, news(both).notes], ['partial', ['BEA'], ['None found. Checked: Federal Reserve, Census Bureau, BLS.', 'Not read: BEA.']]);
  const only = await on({income: refused, census: refused, fed: refused, cpi: null, jobs: null});
  assert.deepEqual([names(only), news(only).status, news(only).checked, news(only).pending, news(only).notes],
    [['GDP'], 'delivered', ['BEA (GDP)'], {cpi: 'unread', unemployment: 'unread'}, ['Not read: Federal Reserve, BEA (personal income), Census Bureau, BLS.']]);
});

test('US: a page of the BEA that is behind the plan proves no quiet day', async () => {
  const second = {...GDP, title: 'GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026', released: 'November 25, 2026', next: 'December 23, 2026', text: 'Real GDP increased.', path: '/news/2026/gdp-second-estimate'};
  const october = {...INCOME, title: 'Personal Income and Outlays, October 2026', released: 'November 25, 2026', next: 'December 23, 2026', text: 'Personal income increased.', path: '/news/2026/income-october'};
  const shown = {'GDP|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z', 'Personal income and spending|October 2026': '2026-11-26T13:01:00.000Z'};
  const plan = utc => ({events: [{id: 'us-census-2026-12-10', utc: '2026-12-10T13:30:00Z'}, {id: 'us-gdp-2026-12-23', utc}]});
  const on = (change, now = DEC24) => us({gdp: second, income: october, previous: withRecord('2026-12-22T13:02:00.000Z', {shown}), now, ...change});
  // Until the hour itself nothing is due: 8:30 in New York, or the hour in our calendar. The run of the 23rd is at 8:02.
  assert.equal(news(await on({}, DEC23)).status, 'quiet');
  const LATE = 'Due on Dec 23, but not found at the publisher yet: ', soon = 'January 28, 2027';
  for (const [change, now, named] of [[{}, '2026-12-23T13:31:00Z', 'BEA'], [{calendar: plan('2026-12-23T15:00:00Z')}, '2026-12-23T14:59:00Z', 'BEA (personal income)'],
    [{calendar: plan('2026-12-23T15:00:00Z')}, '2026-12-23T15:01:00Z', 'BEA'], [{}, DEC24, 'BEA'], [{calendar: refused}, DEC24, 'BEA'],
    // The page can name a later day for the next release, or none, and our calendar still knows of one in between.
    [{gdp: {...second, next: soon}, income: {...october, next: soon}, calendar: plan('2026-12-23T13:30:00Z')}, DEC24, 'BEA (GDP)'],
    [{gdp: {...second, next: null}, calendar: plan('2026-12-23T13:30:00Z')}, DEC24, 'BEA']]) {
    const report = news(await on(change, now));
    assert.deepEqual([report.status, report.gaps, report.pending, report.notes.slice(1)], ['partial', [named], named === 'BEA (personal income)' ? {} : {gdp: 'due'}, [LATE + named + '.']], named + ' ' + now);
  }
  // Two releases behind, it is the first of them that a reader has missed since.
  const twice = news(await on({gdp: {...second, next: 'December 22, 2026'}, calendar: plan('2026-12-23T13:30:00Z')}));
  assert.equal(twice.notes[1], 'Due on Dec 22, but not found at the publisher yet: BEA (GDP).');
  // Two pages behind two plans are two lines.
  const apart = news(await on({gdp: {...second, next: 'December 22, 2026'}}));
  assert.deepEqual([apart.gaps, apart.notes.slice(1)], [['BEA'], ['Due on Dec 22, but not found at the publisher yet: BEA (GDP).', LATE + 'BEA (personal income).']]);
  // Without a day for the next release, from the page or from our calendar, nobody knows whether this one is the newest.
  for (const next of [null, 'to be announced', 'November 25, 2026']) {
    const open = news(await on({gdp: {...second, next}}, DEC23));
    assert.deepEqual([open.status, open.gaps, open.pending, open.notes.slice(1)],
      ['partial', ['BEA (GDP)'], {gdp: 'open'}, ['A newer release may be missing, because the page does not say when it is due: BEA (GDP).']], String(next));
  }
  assert.equal(news(await on({gdp: {...second, next: null}, calendar: plan('2026-12-23T13:30:00Z')}, DEC23)).status, 'quiet', 'our calendar says that nothing was due yet');
  assert.equal(news(await on({gdp: {...second, next: null}, calendar: plan('on some day')}, DEC23)).status, 'partial', 'an entry without a time says nothing');
  // Once the page has it, it is listed under its own day.
  const late = await on({}), then = await us({gdp: GDP, income: INCOME, previous: follow(late, DEC24), now: DEC25});
  assert.deepEqual([sources(then), news(then).pending], [['BEA, Dec 23 (missed by the last brief)', 'BEA, Dec 23 (missed by the last brief)'], {}]);
});

test('US: a page of the BEA that goes back to an earlier release is an old one, and its figure waits', async () => {
  // Neither the page nor our calendar speaks of a release that was due: only the record can tell.
  const calendar = {events: [{id: 'us-gdp-2027-01-28', utc: '2027-01-28T13:30:00Z'}]}, KNOWN = {'Personal income and spending|November 2026': DEC24};
  const page = (estimate, quarter) => ({...GDP, title: 'GDP (' + estimate + ' Estimate), ' + quarter, next: null, path: '/news/2026/gdp-' + estimate.toLowerCase(), text: 'Real GDP increased.', tiles: [['Q' + quarter[0] + quarter.slice(-5), '+2.8%']]});
  const on = (shown, change) => us({gdp: page('Third', '3rd Quarter 2026'), income: INCOME, calendar, previous: withRecord('2027-01-04T13:01:00.000Z', {shown}), now: '2027-01-05T13:01:00.000Z', ...change});
  const Q3 = '3rd Quarter 2026', Q2 = '2nd Quarter 2026';
  for (const [had, estimate, quarter, older] of [[Q3 + ', third estimate', 'Second', Q3, true], [Q3 + ', third estimate', 'Advance', Q3, true], [Q3 + ', second estimate', 'Advance', Q3, true], [Q3 + ', updated estimate', 'Initial', Q3, true],
    [Q3 + ', advance estimate', 'Third', Q2, true], [Q3 + ', third estimate', 'Third', Q3, false], [Q3 + ', second estimate', 'Third', Q3, false], [Q3 + ', initial estimate', 'Updated', Q3, false], [Q2 + ', third estimate', 'Advance', Q3, false],
    // An estimate whose place in the order nobody knows is not judged, and neither is what stands on record without a period.
    [Q3 + ', third estimate', 'Fourth', Q3, false], [Q3 + ', fourth estimate', 'Third', Q3, false], ['soon', 'Second', Q3, false], ['', 'Second', Q3, false]]) {
    // When a brief had it does not matter, and neither does it whether one has listed it at all (null).
    for (const listed of [DEC24, null, 'before ' + DEC24]) {
      const shown = {...KNOWN, ['GDP|' + had]: listed}, {status, gaps, pending, notes, memory} = news(await on(shown, {gdp: page(estimate, quarter)})), what = had + ', then ' + estimate + ' ' + quarter + ', ' + listed;
      if (older) assert.deepEqual([status, gaps, pending, notes.slice(1), memory.shown], ['partial', ['BEA (GDP)'], {gdp: 'older'}, [HELD_BACK + 'BEA (GDP).'], shown], what);
      else assert.deepEqual([gaps, pending], [[], {}], what);
    }
  }
  // One statistic says nothing of the other.
  assert.deepEqual(news(await on({'GDP|3rd Quarter 2026, third estimate': DEC24, 'Personal income and spending|December 2026': DEC24}, {income: {...INCOME, next: null}, gdp: page('Third', Q3)})).pending, {});
  // Personal income: this is no release that is late, although the old page still names the day of the next one.
  const back = news(await on({...KNOWN, ['GDP|' + Q3 + ', third estimate']: DEC24}, {income: {...INCOME, title: INCOME.title.replace('November', 'October'), released: 'November 25, 2026', next: 'December 23, 2026'}}));
  assert.deepEqual([back.items, back.gaps, back.pending, back.notes.slice(1)], [[], ['BEA (personal income)'], {}, [HELD_BACK + 'BEA (personal income).']]);
});

test('US: a decision that moves the target range makes the range from before it an old one', async () => {
  const link = 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm', fed = [item({title: 'Federal Reserve issues FOMC statement', link, at: 'Wed, 09 Dec 2026 19:00:00 GMT'})];
  const statement = words => '<p>December 09, 2026</p><h3>Federal Reserve issues FOMC statement</h3><p>The Committee decided to ' + words + ' percent.</p>', SEPTEMBER = ['September 17', 25, 0, '3.75-4.00'];
  const RAISE = 'raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4', LOWER = 'lower the target range for the federal funds rate by 1/4 percentage point to 3-1/2 to 3-3/4', HOLD = 'maintain the target range for the federal funds rate at 3-3/4 to 4';
  const second = {...GDP, title: 'GDP (Second Estimate), 3rd Quarter 2026', released: 'November 25, 2026', next: 'December 23, 2026', text: 'Real GDP increased.', tiles: [['Q3 2026 (2nd)', '+2.8%']]}, shown = {'GDP|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z'};
  const old = fedChanges([[2026, [SEPTEMBER]]]), current = fedChanges([[2026, [['December 10', 25, 0, '4.00-4.25'], SEPTEMBER]]]);
  const on = (words, fedRange, more) => us({fed, gdp: second, statement: words && statement(words), fedRange, previous: withRecord('2026-12-09T13:01:00.000Z', {shown}), now: '2026-12-10T13:01:00.000Z', ...more});
  for (const [words, fedRange, pending, newest] of [[RAISE, old, {fedRange: 'older'}, {fedRange: '2026-12-09'}], [LOWER, old, {fedRange: 'older'}, {fedRange: '2026-12-09'}], [RAISE, current, {}, {fedRange: '2026-12-09'}], [HOLD, old, {}, {}], [HOLD, current, {}, {}], [undefined, old, {}, {}]]) {
    const run = await on(words, fedRange), report = news(run), what = String(words).slice(0, 8);
    assert.deepEqual([report.items.length, report.gaps, report.pending, report.memory.newest], [1, [], pending, newest], what);
    // The post names it as missing under the new decision, and the file passes its gate.
    const {message, payload} = briefOf('US', run, {now: '2026-12-10T13:01:00.000Z'}), waits = Object.keys(pending).length > 0;
    assert.deepEqual([message.includes('Fed target range <code>'), Object.hasOwn(payload.figures, 'fedRange'), payload.health.missing, /not available for this brief: Fed target range\./.test(message)], [!waits, !waits, waits ? ['Fed target range'] : [], waits], what);
    assert.deepEqual(validateBrief(payload, {edition: 'US', now: Date.parse('2026-12-10T13:01:00.000Z')}).errors, [], what);
    assert.equal(payload.officialReleases.memory.newest.fedRange, waits ? '2026-12-09' : run.data.figures.fedRange.at, what);
  }
  // The next brief no longer lists the decision, and still knows of it, until the page has the new range.
  const first = await on(RAISE, old), later = {previous: follow(first, '2026-12-10T13:01:00.000Z'), now: '2026-12-11T13:01:00.000Z'};
  assert.deepEqual([news(await on(RAISE, old, later)).items, news(await on(RAISE, old, later)).pending], [[], {fedRange: 'older'}]);
  assert.deepEqual(news(await on(RAISE, current, later)).pending, {});
  // The range of a later day on record stays, and one of an earlier day gives way.
  const recorded = async at => news(await on(RAISE, current, {previous: withRecord('2026-12-09T13:01:00.000Z', {shown, newest: {fedRange: at}})})).memory.newest;
  assert.deepEqual([await recorded('2026-12-10'), await recorded('2026-09-17')], [{fedRange: '2026-12-10'}, {fedRange: '2026-12-09'}]);
});

test('US: a release of the BEA counts once its hour has passed for certain, and is tried again until then', async () => {
  const HELD = 'Held until the hour of release has passed for certain: ', given = {gdp: GDP, income: INCOME}, own = 'https://www.bea.gov' + GDP.path;
  const plan = utc => ({events: [{id: 'us-gdp-2026-12-23', utc}]}), previous = withRecord('2026-12-22T13:02:00.000Z');
  // A page that shows the release before its hour, at 8:02 in New York. That is a planted fault: no publisher did it.
  const early = await us({...given, previous, now: DEC23});
  assert.deepEqual([news(early).status, news(early).items, news(early).gaps, news(early).pending, news(early).notes.slice(1), news(early).memory.shown], ['partial', [], ['BEA'], {gdp: 'held'}, [HELD + 'BEA.'], {}]);
  // The next brief lists both, and the one after it neither.
  const next = await us({...given, previous: follow(early, DEC23), now: DEC24});
  assert.deepEqual([sources(next), news(next).gaps, news(next).pending], [['BEA, Dec 23', 'BEA, Dec 23'], [], {}]);
  assert.equal(news(await us({...given, previous: follow(next, DEC24), now: DEC25})).status, 'quiet');
  // At 9:02 the hour has passed: by the release's own page, or by our calendar when that page cannot be read. With
  // neither the brief waits until the day is over in New York. Only the publisher's page gives an hour to state (W90).
  const at9 = '2026-12-23T14:02:00Z', unread = {[own]: refused, ['https://www.bea.gov' + INCOME.path]: refused};
  const stated = await us({...given, previous, now: at9});
  assert.deepEqual([sources(stated), news(stated).items.map(({published}) => published)], [['BEA, Dec 23', 'BEA, Dec 23'], ['2026-12-23T13:30:00.000Z', '2026-12-23T13:30:00.000Z']]);
  const planned = await us({...given, pages: unread, calendar: plan('2026-12-23T13:30:00Z'), previous, now: at9});
  assert.deepEqual([news(planned).items.map(({name, published}) => [name, published]), news(planned).notes], [[['GDP', '2026-12-23']], [HELD + 'BEA (personal income).']]);
  assert.deepEqual(news(await us({...given, pages: unread, previous, now: at9})).notes.slice(1), [HELD + 'BEA.']);
  // Only the plan for that day counts, not one for another.
  const another = {events: [{id: 'us-gdp-2026-11-25', utc: '2026-11-25T13:30:00Z'}, {id: 'us-gdp-2026-12-23', utc: '2026-12-23T15:00:00Z'}]};
  assert.deepEqual(news(await us({...given, pages: unread, calendar: another, previous, now: at9})).notes.slice(1), [HELD + 'BEA.']);
  // A run short of time reads no more pages. It still has the hour of our calendar, or the day once it is over.
  const short = more => us({...given, previous, edit: code => code.replace('hasTime, now, figures })', 'hasTime: () => false, now, figures })'), ...more});
  const hurried = await short({calendar: plan('2026-12-23T13:30:00Z'), now: at9});
  assert.deepEqual([names(hurried), hurried.asked.some(url => url.includes('bea.gov/news/'))], [['GDP'], false]);
  assert.equal(news(await short({now: DEC24})).items.length, 2);
  assert.deepEqual(news(await us({...given, pages: unread, previous, now: '2026-12-24T04:59:00Z'})).notes.slice(1), [HELD + 'BEA.'], 'one minute before midnight in New York');
  assert.deepEqual(news(await us({...given, pages: unread, previous, now: '2026-12-24T05:00:00Z'})).items.map(({published}) => published), ['2026-12-23', '2026-12-23'], 'then the day alone is known');
  // The publisher's own hour goes before our calendar's.
  const late = {[own]: beaOwnPage({...GDP, clock: '10:00 a.m.'})};
  assert.deepEqual(news(await us({...given, pages: late, calendar: plan('2026-12-23T13:30:00Z'), previous, now: at9})).notes, [HELD + 'BEA (GDP).']);
  assert.equal(news(await us({...given, pages: late, previous, now: '2026-12-23T15:01:00Z'})).items[0].published, '2026-12-23T15:00:00.000Z');
  // An own page about another release, or another day, proves nothing: the release is held until the two agree.
  for (const other of [{...GDP, title: 'GDP by State, 3rd Quarter 2026'}, {...GDP, released: 'December 22, 2026'}, {...GDP, released: 'December 23, 2025'}]) {
    const run = await us({...given, pages: {[own]: beaOwnPage(other)}, previous: withRecord(DEC23), now: DEC24});
    assert.deepEqual([names(run), news(run).pending, news(run).notes], [['Personal income and spending'], {gdp: 'held'}, [HELD + 'BEA (GDP).']]);
    assert.deepEqual(sources(await us({...given, previous: follow(run, DEC24), now: DEC25})), ['BEA, Dec 23 (missed by the last brief)']);
  }
  // A comma more in the title is the same release.
  const comma = beaOwnPage({...GDP, title: GDP.title.replace('GDP (', 'GDP, (')});
  assert.deepEqual(news(await us({...given, pages: {[own]: comma}, previous: withRecord(DEC23), now: DEC24})).gaps, []);
  // An own page of another form is as good as none. Noon and the afternoon are hours too.
  for (const [clock, published] of [['8:30', '2026-12-23'], ['12:00 p.m.', '2026-12-23T17:00:00.000Z'], ['2:00 p.m.', '2026-12-23T19:00:00.000Z']]) {
    assert.equal(news(await us({...given, pages: {[own]: beaOwnPage({...GDP, clock})}, previous: withRecord(DEC23), now: DEC24})).items[0].published, published);
  }
  // A page dated tomorrow is held as well.
  const tomorrow = await us({income: INCOME, gdp: {...GDP, released: 'December 25, 2026'}, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([names(tomorrow), news(tomorrow).notes], [['Personal income and spending'], [HELD + 'BEA (GDP).']]);
});

// The three estimates of the third quarter as the BEA published them, 3.4, 4.3 and 4.3 percent, from the table in its
// release of 23 December 2026. Every daily brief from 28 October to 26 December, on the page as it stood at that hour.
test('US: the three estimates of a quarter are listed once each, with the figure of their own day', async () => {
  const estimate = ([stage, released, figure], next, clock) => ({title: 'GDP (' + stage + ' Estimate), 3rd Quarter 2026', released, next, path: '/news/2026/gdp-' + stage.toLowerCase(), out: Date.parse(released + ' ' + clock),
    tiles: [['Q3 2026 (' + {Advance: 'Adv.', Second: '2nd', Third: '3rd'}[stage] + ')', '+' + figure + '%']], text: GDP.text.replace('3.1 percent', figure + ' percent').replace('third estimate', stage.toLowerCase() + ' estimate')});
  const pages = [{...GDP, title: 'GDP (Third Estimate), 2nd Quarter 2026', released: 'September 24, 2026', next: 'October 29, 2026', tiles: [['Q2 2026 (3rd)', '+2.2%']], text: 'Real GDP increased.', out: 0},
    estimate(['Advance', 'October 29, 2026', '3.4'], 'November 25, 2026', '08:30 EDT'), estimate(['Second', 'November 25, 2026', '4.3'], 'December 23, 2026', '08:30 EST'),
    estimate(['Third', 'December 23, 2026', '4.3'], 'January 28, 2027', '08:30 EST')];
  const listed = [], shown = [], line = (figure, stage) => 'Real gross domestic product (GDP) increased at an annual rate of ' + figure + ' percent in the third quarter of 2026 (' + stage + ' estimate).';
  const september = {cpi: '2026-09', jobs: '2026-09'};
  let previous = withRecord('2026-10-27T13:01:00.000Z', {months: {'Consumer prices (CPI)': 'Sep 2026', Unemployment: 'Sep 2026'}});
  for (let time = Date.parse('2026-10-28T13:01:00Z'); time < Date.parse('2026-12-27T00:00:00Z'); time += 86400000) {
    const now = new Date(time).toISOString(), run = await us({gdp: pages.findLast(({out}) => out <= time), ...september, previous, now}), {items, gaps, pending} = news(run), {at, value, estimate: stage} = run.data.figures.gdp;
    assert.deepEqual([gaps, pending], [[], {}], now);
    listed.push(...items.map(({from, text}) => [now.slice(0, 10), from, text]));
    if (shown.at(-1)?.[3] !== stage || shown.at(-1)?.[1] !== at) shown.push([now.slice(0, 10), at, value, stage]);
    previous = follow(run, now);
  }
  // In October 8:30 in New York is before the brief of the same day. From November it is after it.
  assert.deepEqual(listed, [['2026-10-29', 'BEA, Oct 29', line('3.4', 'advance')], ['2026-11-26', 'BEA, Nov 25', line('4.3', 'second')], ['2026-12-24', 'BEA, Dec 23', line('4.3', 'third')]]);
  // The brief's own figure changes on the same days, and says which estimate it is.
  assert.deepEqual(shown, [['2026-10-28', '2026-Q2', 2.2, 'third'], ['2026-10-29', '2026-Q3', 3.4, 'advance'], ['2026-11-26', '2026-Q3', 4.3, 'second'], ['2026-12-24', '2026-Q3', 4.3, 'third']]);
});

test('US: 28 January 2027, when both come out half an hour after the brief, and a summer morning, when they come out before it', async () => {
  const titles = {gdp: 'GDP (Advance Estimate), 4th Quarter and Year 2026', income: 'Personal Income and Outlays, December 2026'}, next = 'January 28, 2027';
  const old = {gdp: {...GDP, next}, income: {...INCOME, next}}, calendar = {events: [{id: 'us-gdp-2027-01-28', utc: '2027-01-28T13:30:00Z'}]}, months = {cpi: '2026-12', jobs: '2026-12'};
  const fresh = Object.fromEntries(Object.entries(titles).map(([page, title]) => [page, {title, released: next, next: 'February 26, 2027', text: 'It increased.', path: '/news/2027/' + page, tiles: [['Q4 2026 (Adv.)', '+2.0%']]}]));
  const shown = {'GDP|3rd Quarter 2026, third estimate': DEC24, 'Personal income and spending|November 2026': DEC24}, settled = {'Consumer prices (CPI)': 'Dec 2026', Unemployment: 'Dec 2026'};
  const first = await us({...old, ...months, calendar, previous: withRecord('2027-01-27T13:01:00.000Z', {shown, months: settled}), now: '2027-01-28T13:01:00Z'});
  assert.deepEqual([news(first).status, news(first).notes], ['quiet', [NOTHING_NEW]], '21:01 in Malaysia: they are due at 21:30');
  const second = await us({...fresh, ...months, calendar, previous: follow(first, '2027-01-28T13:01:00.000Z'), now: '2027-01-29T13:01:00Z'});
  assert.deepEqual(news(second).items.map(({name, period, from}) => [name, period, from]), [['GDP', '4th Quarter and Year 2026, advance estimate', 'BEA, Jan 28'], ['Personal income and spending', 'December 2026', 'BEA, Jan 28']]);
  const third = await us({...fresh, ...months, calendar, previous: follow(second, '2027-01-29T13:01:00.000Z'), now: '2027-01-30T13:01:00Z'});
  assert.deepEqual([news(third).status, news(third).gaps], ['quiet', []]);
  // The figure under Economy changes on the same day as the list.
  assert.deepEqual([first, second, third].map(({data}) => data.figures.gdp.at), ['2026-Q3', '2026-Q4', '2026-Q4']);
  // In summer 8:30 in New York is 20:30 in Malaysia, half an hour before the brief.
  const july = {gdp: {...GDP, title: 'GDP (Advance Estimate), 2nd Quarter 2026', released: 'July 30, 2026', text: 'It increased.'}, calendar: {events: [{id: 'us-gdp-2026-07-30', utc: '2026-07-30T12:30:00Z'}]}, cpi: '2026-06', jobs: '2026-06'};
  const june = {'Consumer prices (CPI)': 'Jun 2026', Unemployment: 'Jun 2026'}, summer = await us({...july, previous: withRecord('2026-07-29T13:01:00Z', {since: '2026-06-01T13:00:00.000Z', months: june}), now: '2026-07-30T13:01:00Z'});
  assert.deepEqual([sources(summer), news(summer).items[0].published], [['BEA, Jul 30'], '2026-07-30T12:30:00.000Z']);
  assert.equal(news(await us({...july, previous: follow(summer, '2026-07-30T13:01:00Z'), now: '2026-07-31T13:01:00Z'})).status, 'quiet');
});

test('US: a summary of an unexpected form is left out, and the release is named all the same', async () => {
  for (const text of ['', INCOME.text.replace('Personal income increased', 'Personal income ' + 'rose and fell '.repeat(90))]) {
    const {items} = news(await us({income: {...INCOME, text}, previous: withRecord(DEC23), now: DEC24}));
    assert.deepEqual(items.map(release => [release.text, release.url]),
      [['Personal income and spending, November 2026: released; see the publisher\'s page for the figures.', 'https://www.bea.gov' + INCOME.path]]);
  }
});

// L's W83: without a page of the publisher's there is no evidence for a figure.
test('a figure is quoted only with a link to the publisher\'s own website', async () => {
  const unproven = name => name + ': released. It came without a link to the publisher\'s own page, so its figures are left out.';
  const linked = async link => news(await us({census: [HOMES.replace(/<link>.*<\/link>/, '<link>' + link + '</link>')], previous: withRecord(DEC23), now: DEC24}));
  // Nothing, a script, a path alone, another website, and names that only look like the publisher's.
  for (const link of ['', 'javascript:alert(1)', '/construction/nrs', 'https://example.org/census.gov', 'https://census.gov.example.org/nrs', 'https://notcensus.gov/nrs',
    'https://census.gov@example.org/nrs', 'https://www.census.gov/nrs">x', 'https://www.bea.gov/nrs']) {
    const {items, notes, status} = await linked(link);
    assert.deepEqual([items.map(({text, url}) => [text, url]), notes, status], [[[unproven('New home sales, November 2026'), null]], [], 'delivered'], link);
  }
  // The publisher's own site in any spelling, always opened over a secure connection.
  for (const [link, url] of [['http://www.census.gov/construction/nrs/', 'https://www.census.gov/construction/nrs/'], ['www.census.gov/nrs', 'https://www.census.gov/nrs'],
    ['https://census.gov', 'https://census.gov/'], ['HTTPS://WWW.CENSUS.GOV/nrs', 'https://WWW.CENSUS.GOV/nrs']]) {
    const {items, notes} = await linked(link);
    assert.deepEqual([items[0].url, items[0].text.startsWith('Sales of new single-family houses'), notes], [url, true, [CENSUS_NOTE]], link);
  }
  // The BEA's page links within its own website, or it proves nothing.
  for (const path of ['https://example.org/news/2026/income', '/data/income', '#', '/news/<b>']) {
    const run = await us({income: {...INCOME, path}, previous: withRecord(DEC23), now: DEC24}), [release] = news(run).items;
    assert.deepEqual([release.url, release.text, run.asked.some(url => url.includes('/news/'))], [null, unproven('Personal income and spending, November 2026'), false], path);
  }
  // A page elsewhere is never opened: not for a decision, and not for a figure of the bureau's.
  const elsewhere = 'https://example.org/monetary20261209a.htm', at = 'Wed, 09 Dec 2026 19:00:00 GMT';
  const decided = await us({fed: [item({title: 'Federal Reserve issues FOMC statement', link: elsewhere, at})], previous: withRecord('2026-12-09T13:01:00Z'), now: '2026-12-10T13:01:00Z'});
  const profits = await china({pages: [listing(PROFITS).replaceAll('./202612/', 'https://example.org/')], previous: withRecord(FRIDAY), now: MONDAY});
  for (const [run, name] of [[decided, 'Fed policy decision'], [profits, 'Profits at larger industrial firms, January–November 2026']]) {
    assert.deepEqual([sentences(run), news(run).items[0].url, run.asked.some(url => url.includes('example.org'))], [[unproven(name)], null, false]);
  }
});

// L's W83: what identifies a release is what it is about, and never the date alone.
test('US: a release that is given a new date is not listed again', async () => {
  const dated = released => ({income: {...INCOME, released}}), first = await us({...dated('December 23, 2026'), previous: withRecord(DEC23), now: DEC24});
  assert.equal(news(first).items.length, 1);
  assert.equal(news(await us({...dated('December 24, 2026'), previous: follow(first, DEC24), now: DEC25})).status, 'quiet');
  // Nor months later, when its entry has left the record: that period is no news any more.
  const summer = await us({...dated('June 7, 2027'), previous: follow(first, '2027-06-07T12:01:00Z'), now: '2027-06-08T12:01:00Z'});
  assert.deepEqual([news(summer).status, news(summer).memory.shown], ['quiet', {}]);
  // Nor when no brief has listed it, because it came out before the list began. That is noted in the first run that sees it.
  const start = await us({gdp: GDP, ...dated('December 21, 2026'), previous: before(DEC23), now: DEC24});
  assert.deepEqual([news(start).items.map(({name}) => name), news(start).memory.shown], [['GDP'], {'Personal income and spending|November 2026': null, 'GDP|3rd Quarter 2026, third estimate': DEC24}]);
  assert.equal(news(await us({gdp: GDP, ...dated('December 24, 2026'), previous: follow(start, DEC24), now: DEC25})).status, 'quiet');
  // One feed can hold both entries at once, on that first day too.
  const both = [HOMES, HOMES.replace('Wed, 23 Dec 2026 10', 'Tue, 22 Dec 2026 10')];
  assert.equal(news(await us({census: both, previous: before(DEC23), now: DEC24})).status, 'quiet');
  // A decision has no period. Its own page identifies it.
  const decision = at => ({fed: [item({title: 'Federal Reserve issues FOMC statement', link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261223a.htm', at})]});
  const decided = await us({...decision(RELEASED), previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(Object.keys(news(decided).memory.shown), ['Fed policy decision|monetary20261223a']);
  assert.equal(news(await us({...decision('Thu, 24 Dec 2026 10:00:00 EST'), previous: follow(decided, DEC24), now: DEC25})).status, 'quiet');
  // The next month and the next estimate are releases of their own.
  const known = await us({gdp: GDP, income: INCOME, previous: withRecord(DEC23), now: DEC24}), released = 'January 29, 2027';
  const january = {income: {...INCOME, title: INCOME.title.replace('November', 'December'), text: '', released}, gdp: {...GDP, title: GDP.title.replace('Third', 'Fourth'), text: '', released}};
  assert.equal(news(await us({...january, previous: follow(known, '2027-01-29T13:01:00Z'), now: '2027-01-30T13:01:00Z'})).items.length, 2);
});

test('US: a release that names no period, or one that is not over, is left out by name and not placed by guess', async () => {
  const homes = LEFT_OUT + 'New home sales.', table = /<p><br>.*<\/p>/, tableless = HOMES.replace(table, '');
  for (const words of ['', '<p><br>December 2027: 1.0% Change<br></p>', '<p><br>Smarch 2026: 1.0% Change<br></p>']) {
    const odd = {census: [HOMES.replace(table, words), DURABLE]}, run = await us({...odd, previous: withRecord(DEC23), now: DEC24});
    assert.deepEqual([names(run), news(run).notes], [['Durable goods orders'], [homes, CENSUS_NOTE]], words);
    // It has its date, so one brief is enough to name it; and once its table is mended it is listed, late.
    const quiet = await us({...odd, previous: follow(run, DEC24), now: DEC25});
    assert.deepEqual([news(quiet).status, news(quiet).notes.length], ['quiet', 1]);
    assert.deepEqual(sources(await us({census: [HOMES, DURABLE], previous: follow(quiet, DEC25), now: DEC26})), ['Census Bureau, Dec 23 (missed by the last brief)']);
  }
  // A feed whose entries are all dated was read, whatever else is missing from them.
  for (const [at, notes] of [['Mon, 23 Nov 2026 10:00:00 EST', [NOTHING_NEW]], ['Wed, 23 Dec 2026 10:00:00 EST', [NONE_FOUND, homes]]]) {
    const answer = feed(tableless.replace('Wed, 23 Dec 2026 10:00:00 EST', at));
    assert.deepEqual(news(await us({census: answer, previous: withRecord(DEC23), now: DEC24})).notes, notes);
  }
  // One from before the list began is not named at all, and hides none that comes later.
  const nameless = at => tableless.replace('Wed, 23 Dec 2026 10:00:00 EST', at);
  const long = await us({gdp: GDP, census: [nameless('Wed, 28 Oct 2026 08:30:00 EDT')], previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([news(long).notes, Object.keys(news(long).memory.shown)], [[], ['GDP|3rd Quarter 2026, third estimate']]);
  const fresh = await us({gdp: GDP, census: [nameless('Thu, 24 Dec 2026 08:30:00 EST')], previous: follow(long, DEC24), now: DEC25});
  assert.deepEqual([news(fresh).status, news(fresh).notes[1]], ['partial', homes]);
  // Nor is a month of the labour department's that is not over: its figure is no reading.
  for (const [month, day] of [['2027-12', '2026-12-11'], ['2026-12', '2026-12-11'], ['2026-12', '2026-12-31']]) {
    const ahead = await us({cpi: month, calendar: planned(month, '2026-12-10T13:30:00Z', ['cpi']), previous: withRecord('2026-12-10T13:01:00Z'), now: day + 'T13:01:00Z'});
    assert.deepEqual([news(ahead).items, news(ahead).notes[1], news(ahead).pending, news(ahead).memory.months['Consumer prices (CPI)']], [[], 'Not read: BLS (consumer prices).', {cpi: 'unread'}, 'Oct 2026']);
  }
});

test('US: a time without a zone is not trusted, and a release stamped after the run waits for the next brief', async () => {
  const stamped = (at, previous = withRecord(DEC23), now = DEC24) => us({census: [HOMES.replace('Wed, 23 Dec 2026 10:00:00 EST', at)], previous, now});
  for (const at of ['Wed, 23 Dec 2026 23:30:00', 'soon', '']) {
    const run = await stamped(at);
    assert.deepEqual([news(run).status, news(run).items], ['partial', []], at + ': no quiet day is claimed');
    assert.deepEqual(news(run).notes, [NONE_FOUND, LEFT_OUT + 'New home sales.']);
    // With its time in place, the next brief has it, and says that it is late.
    assert.deepEqual(sources(await stamped(RELEASED, follow(run, DEC24), DEC25)), ['Census Bureau, Dec 23 (missed by the last brief)']);
  }
  // An entry from weeks ago needs no zone to be old.
  assert.equal(news(await stamped('Wed, 28 Oct 2026 08:30:00')).status, 'quiet');
  assert.equal(news(await stamped('Wed, 23 Dec 2026 08:30:00 -0500')).items[0].published, '2026-12-23T13:30:00.000Z');
  const early = await stamped('Thu, 24 Dec 2026 08:30:00 EST');
  assert.equal(news(early).status, 'quiet');
  assert.deepEqual(sources(await stamped('Thu, 24 Dec 2026 08:30:00 EST', follow(early, DEC24), DEC25)), ['Census Bureau, Dec 24']);
});

test('US: a publisher that could not be read is named, and its release follows in the next brief, marked as missed', async () => {
  const read = {income: INCOME, census: [DURABLE]};
  // Refused, a web page, nothing at all, a feed without entries, and one whose titles name none of the releases.
  for (const failure of [refused, '<!doctype html><title>Before you continue</title>', '', feed(), feed(item({title: 'Data tools, updated', at: RELEASED}))]) {
    // The first brief of this kind has no record of earlier ones: a failure then loses nothing either.
    for (const previous of [before(DEC23), withRecord(DEC23)]) {
      const first = await us({...read, census: failure, previous, now: DEC24});
      assert.deepEqual([sources(first), news(first).notes, news(first).gaps, news(first).status], [['BEA, Dec 23'], ['Not read: Census Bureau.'], ['Census Bureau'], 'delivered']);
      const next = await us({...read, previous: follow(first, DEC24), now: DEC25});
      assert.deepEqual(sources(next), ['Census Bureau, Dec 23 (missed by the last brief)']);
      assert.equal(news(await us({...read, previous: follow(next, DEC25), now: DEC26})).status, 'quiet');
    }
  }
  const others = {income: refused, census: refused, fed: refused, cpi: null, jobs: null}, waits = {cpi: 'unread', unemployment: 'unread'};
  const none = await us({...others, gdp: refused, previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([news(none).status, news(none).checked, news(none).gaps, news(none).pending, news(none).notes],
    ['failed', [], ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS'], {gdp: 'unread', ...waits}, ['None listed: no publisher could be read.']]);
  // One held, the others unread, and nobody settled: that is no quiet day, and nobody is called checked.
  const nobody = await us({...others, gdp: GDP, previous: withRecord('2026-12-22T13:02:00.000Z'), now: DEC23});
  assert.deepEqual([news(nobody).status, news(nobody).checked, news(nobody).pending, news(nobody).notes], ['partial', [], {gdp: 'held', ...waits}, ['None found in what could be read.',
    'Not read: Federal Reserve, BEA (personal income), Census Bureau, BLS.', 'Held until the hour of release has passed for certain: BEA (GDP).']]);
});

test('US: one release at two addresses is one card, and a new estimate of a quarter is a release of its own', async () => {
  const run = await us({census: [HOMES, HOMES.replace('gov/release', 'gov/copy')], previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual(news(run).items.map(({url}) => url), ['https://www.census.gov/release']);
  // Of the two, one that can be dated stands before one that cannot.
  const twin = await us({census: [HOMES.replace('10:00:00 EST', '10:00:00').replace('gov/release', 'gov/copy'), HOMES], previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([news(twin).items.map(({url}) => url), news(twin).notes], [['https://www.census.gov/release'], [CENSUS_NOTE]]);
  const second = {'GDP|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z'};
  assert.match(sentences(await us({gdp: GDP, previous: withRecord(DEC23, {shown: second}), now: DEC24}))[0], /\(third estimate\)\.$/);
});

const calendarReads = ({asked}) => asked.filter(url => url.endsWith('/calendar.json')).length;
const DEC10 = '2026-12-10T13:01:00.000Z', DEC11 = '2026-12-11T13:01:00.000Z', DEC12 = '2026-12-12T13:01:00.000Z', DEC13 = '2026-12-13T13:01:00.000Z', DEC14 = '2026-12-14T13:01:00.000Z';
const november = {cpi: '2026-11', calendar: planned('2026-11', '2026-12-10T13:30:00Z', ['cpi'])};
const NOVEMBER_CPI = ['BLS, scheduled for Dec 10', 'Consumer prices (CPI): the Nov 2026 figure is out, shown under Economy.'];
const NOVEMBER_JOBS = ['BLS, scheduled for Dec 10', 'Unemployment: the Nov 2026 figure is out, shown under Economy.'];
const HELD_BACK = 'An earlier brief had a newer figure than today\'s answer: ';

test('US: a new month of the labour department\'s figures is a release, with the day for which the department had planned it', async () => {
  for (const previous of [before(DEC10), withRecord(DEC10)]) {
    const run = await us({...november, previous, now: DEC11});
    // The service does not say when the figure came out, so the brief does not either (W90).
    assert.deepEqual([cards(run), news(run).items[0].published, calendarReads(run)], [[NOVEMBER_CPI], null, 1]);
    assert.deepEqual([news(run).items[0].url, news(run).notes], ['https://www.bls.gov/news.release/cpi.nr0.htm', ['BLS links open the newest release.']]);
    assert.ok(!run.asked.some(url => url.includes('www.bls.gov')), 'its website refuses programs, and is not asked');
    assert.deepEqual(cards(await us({...november, previous: follow(run, DEC11), now: '2026-12-11T14:30:00Z'})), [NOVEMBER_CPI], 'a second run on the same day shows it again');
    const next = await us({...november, previous: follow(run, DEC11), now: DEC12});
    assert.deepEqual([news(next).status, calendarReads(next)], ['quiet', 1], 'our calendar is read once in each run');
    // An earlier month is no release, and no figure for this brief either. The record keeps the later one (W90).
    const earlier = await us({...november, cpi: '2026-10', previous: follow(run, DEC11), now: DEC12});
    assert.deepEqual([news(earlier).items, news(earlier).pending, news(earlier).notes[1], news(earlier).memory.months['Consumer prices (CPI)']], [[], {cpi: 'older'}, HELD_BACK + 'BLS (consumer prices).', 'Nov 2026']);
    assert.equal(news(await us({...november, previous: follow(earlier, DEC12), now: DEC13})).status, 'quiet', 'and it is no news when it is back');
    // Nor is a figure that is missing for a day.
    const gone = await us({...november, cpi: null, previous: follow(next, DEC12), now: DEC13});
    assert.deepEqual([news(gone).status, news(gone).pending, news(gone).notes[1]], ['partial', {cpi: 'unread'}, 'Not read: BLS (consumer prices).']);
    const back = await us({...november, previous: follow(gone, DEC13), now: DEC14});
    assert.equal(news(back).status, 'quiet');
  }
  // One figure missing: it is named, and the other figure's release is still shown.
  const half = await us({...november, jobs: null, previous: withRecord(DEC10), now: DEC11});
  assert.deepEqual([cards(half), news(half).checked.at(-1), news(half).pending, news(half).notes[0]], [[NOVEMBER_CPI], 'BLS (consumer prices)', {unemployment: 'unread'}, 'Not read: BLS (unemployment).']);
  assert.ok(failures(half).includes('BLS Unemployment'));
});

// L's W89: the same for the labour department as for the BEA. Our calendar's plan for the month decides whether the
// newest figure is out, and whether a newer one is overdue.
test('US: a figure of the labour department waits for the hour of its release, and is behind once a newer one was due', async () => {
  const HELD = 'Held until the hour of release has passed for certain: ', LATE = 'Due on Dec 10, but not found at the publisher yet: ';
  // The service shows November at 8:01 in New York, half an hour before the department releases it: a planted fault.
  const calendar = planned('2026-11', '2026-12-10T13:30:00Z'), both = {cpi: '2026-11', jobs: '2026-11', calendar}, early = await us({...both, previous: withRecord('2026-12-09T13:01:00.000Z'), now: DEC10});
  assert.deepEqual([news(early).status, news(early).items, news(early).gaps, news(early).pending, news(early).notes.slice(1)], ['partial', [], ['BLS'], {cpi: 'held', unemployment: 'held'}, [HELD + 'BLS.']]);
  assert.deepEqual(news(early).memory.months, {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'}, 'nothing is settled');
  const next = await us({...both, previous: follow(early, DEC10), now: DEC11});
  assert.deepEqual([cards(next), news(next).pending], [[NOVEMBER_CPI, NOVEMBER_JOBS], {}]);
  // The hour has passed, and the service still has October alone, for one figure or for both.
  for (const [months, named, waits] of [[{cpi: '2026-10', jobs: '2026-10'}, 'BLS', {cpi: 'due', unemployment: 'due'}], [{cpi: '2026-11', jobs: '2026-10'}, 'BLS (unemployment)', {unemployment: 'due'}]]) {
    const late = await us({...months, calendar, previous: withRecord(DEC10), now: DEC11}), report = news(late);
    assert.deepEqual([report.gaps, report.pending, report.notes.at(named === 'BLS' ? -1 : 0)], [[named], waits, LATE + named + '.']);
    // A later brief has the figure. It was planned for that day, and nobody says on which it came: neither the plan nor
    // an earlier brief is made to answer for it (W90).
    for (const [last, now] of [[DEC11, DEC12], [DEC13, DEC14]]) {
      const then = await us({...both, previous: follow(late, last), now});
      assert.deepEqual([cards(then).at(-1), news(then).items.at(-1).published, news(then).pending], [NOVEMBER_JOBS, null, {}]);
    }
  }
  // The list can have begun after the planned day: what the briefs before it did not have is news all the same.
  assert.deepEqual(cards(await us({...both, previous: before(DEC12), now: DEC13})), [NOVEMBER_CPI, NOVEMBER_JOBS]);
  // No brief is blamed either where no month is on record, because none since the list began could read the service.
  const unread = more => us({...both, previous: withRecord(DEC11, {months: {}, ...more}), now: DEC12});
  assert.deepEqual(cards(await unread()), [NOVEMBER_CPI, NOVEMBER_JOBS]);
  assert.deepEqual(sources(await unread({shown: {'GDP|x': 'yesterday'}})), Array(2).fill(NOVEMBER_CPI[0] + ' (may repeat an earlier post)'), 'a damaged record may have had it');
  // A month that is found when the next one is overdue already is listed, and not said to stand under Economy.
  const september = {'Consumer prices (CPI)': 'Sep 2026', Unemployment: 'Sep 2026'}, all = {events: [...planned('2026-10', '2026-11-13T13:30:00Z').events, ...calendar.events]};
  const overdue = await us({cpi: '2026-10', jobs: '2026-10', calendar: all, previous: withRecord(DEC10, {months: september}), now: DEC11});
  assert.deepEqual([cards(overdue), news(overdue).pending], [['Consumer prices (CPI)', 'Unemployment'].map(name => ['BLS, scheduled for Nov 13', name + ': the Oct 2026 figure is out.']), {cpi: 'due', unemployment: 'due'}]);
  // An entry of the calendar for a month still to come changes nothing, and neither does a calendar that cannot be read.
  for (const other of [planned('2026-11', '2026-12-12T13:30:00Z'), {events: []}, refused]) assert.equal(news(await us({calendar: other, previous: withRecord(DEC10), now: DEC11})).status, 'quiet');
});

// In October 2026 the department gave no change over twelve months, because October 2025 was never surveyed.
test('US: a month without a change over twelve months is released all the same, and the brief\'s figure stays the month before', async () => {
  const index = laborSeries('CUUR0000SA0', {'2026-10': 337.5, '2026-09': 336.9, '2025-10': '-', '2025-09': 324.8}), calendar = planned('2026-10', '2026-11-13T13:30:00Z', ['cpi']);
  const run = await us({cpi: index, jobs: '2026-10', calendar, previous: withRecord('2026-11-13T13:01:00Z', {months: {'Consumer prices (CPI)': 'Sep 2026', Unemployment: 'Oct 2026'}}), now: '2026-11-14T13:01:00Z'});
  assert.deepEqual([cards(run), news(run).pending], [[['BLS, scheduled for Nov 13', 'Consumer prices (CPI): the Oct 2026 figure is out.']], {}], 'it is not said to stand under Economy');
  assert.deepEqual(run.data.figures.cpi, {at: '2026-09', value: 3.7, latest: '2026-10'});
});

// L's W90: such a month was settled at once, and then forgotten when its plan arrived.
test('US: a labour release without a plan is named in each brief until there is one, and its figure stands all the same', async () => {
  for (const [label, months, series, card] of [['Consumer prices (CPI)', {cpi: '2026-11'}, 'cpi', NOVEMBER_CPI], ['Unemployment', {jobs: '2026-11'}, 'empsit', NOVEMBER_JOBS]]) {
    const named = LEFT_OUT + label + '.', calendar = planned('2026-11', '2026-12-10T13:30:00Z', [series]);
    for (const previous of [before(DEC10), withRecord(DEC10)]) {
      // The calendar cannot be read, has no entry for the month, or one whose time cannot be read.
      for (const unknown of [refused, {events: []}, planned('2026-10', '2026-11-13T13:30:00Z'), planned('2026-11', 'soon'), {events: 'none'}]) {
        const first = await us({...months, calendar: unknown, previous, now: DEC11}), second = await us({...months, calendar: unknown, previous: follow(first, DEC11), now: DEC12});
        for (const run of [first, second]) {
          assert.deepEqual([cards(run), news(run).status, news(run).notes[1], news(run).memory.months[label], news(run).pending], [[], 'partial', named, 'Oct 2026', {}]);
          assert.ok(failures(run).includes('BLS ' + label), 'the run notes it for us as well');
        }
        assert.deepEqual(news(second).memory.days, {[DEC11]: [label], [DEC12]: [label]}, 'and so can the Weekly');
        const third = await us({...months, calendar, previous: follow(second, DEC12), now: DEC13});
        assert.deepEqual([cards(third), news(third).memory.months[label]], [[card], 'Nov 2026']);
        assert.equal(news(await us({...months, calendar, previous: follow(third, DEC13), now: DEC14})).status, 'quiet');
      }
      // Without any month on record nobody can tell whether this one is new. It is named once, and the next one is news.
      const start = withRecord(DEC10, {months: {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026', [label]: undefined}});
      const alone = await us({...months, calendar: {events: []}, previous: start, now: DEC11});
      assert.deepEqual([cards(alone), news(alone).notes.includes(named), news(alone).memory.months[label]], [[], true, 'Nov 2026']);
      assert.ok(!news(await us({...months, calendar: {events: []}, previous: follow(alone, DEC11), now: DEC12})).notes.includes(named));
    }
  }
});

// The plan of a month stays known when our calendar cannot be read, and when its file has dropped the day, a week later.
test('US: the record keeps what the labour department had planned, as far as our calendar cannot tell', async () => {
  const calendar = {events: [...planned('2026-11', '2026-12-10T13:30:00Z').events, ...planned('2026-12', '2027-01-13T13:30:00Z').events]}, bare = {events: [{id: 'us-fomc-2027-01-26', date: '2027-01-26'}]};
  const PLANS = {'Consumer prices (CPI)|2026-11': '2026-12-10T13:30:00.000Z', 'Consumer prices (CPI)|2026-12': '2027-01-13T13:30:00.000Z', 'Unemployment|2026-11': '2026-12-10T13:30:00.000Z', 'Unemployment|2026-12': '2027-01-13T13:30:00.000Z'};
  const first = await us({calendar, previous: withRecord('2026-12-09T13:01:00.000Z'), now: DEC10}), late = {cpi: 'due', unemployment: 'due'};
  assert.deepEqual([news(first).status, news(first).memory.plans], ['quiet', PLANS]);
  // The calendar is out of reach from the day itself on: the month is still overdue, and known by its plan when it comes.
  let previous = follow(first, DEC10);
  for (const now of [DEC11, DEC12]) {
    for (const unusable of [{events: []}, {events: 'none'}, {}, 7]) assert.deepEqual(news(await us({calendar: unusable, previous, now})).memory.plans, PLANS);
    const run = await us({calendar: refused, previous, now});
    assert.deepEqual([news(run).pending, news(run).memory.plans], [late, PLANS]);
    previous = follow(run, now);
  }
  assert.deepEqual(cards(await us({cpi: '2026-11', jobs: '2026-11', calendar: refused, previous, now: DEC13})), [NOVEMBER_CPI, NOVEMBER_JOBS]);
  // Three weeks later the file has dropped that day: the same.
  const weeks = {previous: {...previous, generatedAt: '2026-12-30T13:01:00.000Z'}, now: '2026-12-31T13:01:00.000Z'};
  assert.deepEqual(news(await us({calendar: bare, ...weeks})).pending, late);
  assert.deepEqual(cards(await us({cpi: '2026-11', jobs: '2026-11', calendar: bare, ...weeks})), [NOVEMBER_CPI, NOVEMBER_JOBS]);
  // Within the week a calendar that was read decides alone: a day that it does not have was taken back, and one that it
  // has moved is the one that counts.
  const taken = await us({calendar: bare, previous, now: DEC13});
  assert.deepEqual([news(taken).status, news(taken).memory.plans], ['quiet', {}]);
  const moved = await us({calendar: planned('2026-11', '2026-12-16T13:30:00Z'), previous, now: DEC13});
  assert.deepEqual([news(moved).status, news(moved).memory.plans['Unemployment|2026-11']], ['quiet', '2026-12-16T13:30:00.000Z']);
  // The day is the department's own, also for an hour at which it is over in Shanghai: by the calendar, and by the record.
  const evening = {calendar: planned('2026-11', '2026-12-10T18:00:00Z')}, noon = await us({...evening, previous: withRecord('2026-12-09T13:01:00.000Z'), now: DEC10});
  for (const answer of [evening, {calendar: refused}]) assert.deepEqual(news(await us({...answer, previous: follow(noon, DEC10), now: DEC11})).notes.at(-1), 'Due on Dec 10, but not found at the publisher yet: BLS.');
  // So it is once the first day is long past.
  const later = news(await us({calendar: planned('2026-11', '2026-12-16T13:30:00Z'), previous: {...previous, generatedAt: '2026-12-18T13:01:00.000Z'}, now: '2026-12-19T13:01:00.000Z'}));
  assert.deepEqual([later.pending, later.notes.at(-1), later.memory.plans['Unemployment|2026-11']], [late, 'Due on Dec 16, but not found at the publisher yet: BLS.', '2026-12-16T13:30:00.000Z']);
  // What lies before the last month settled is dropped. A damaged part of the record is no plan.
  const settled = await us({cpi: '2026-12', jobs: '2026-12', calendar: refused, previous: {...previous, generatedAt: '2027-01-14T13:01:00.000Z'}, now: '2027-01-15T13:01:00.000Z'});
  assert.deepEqual(news(await us({cpi: '2026-12', jobs: '2026-12', calendar: refused, previous: follow(settled, '2027-01-15T13:01:00.000Z'), now: '2027-01-16T13:01:00.000Z'})).memory.plans,
    {'Consumer prices (CPI)|2026-12': '2027-01-13T13:30:00.000Z', 'Unemployment|2026-12': '2027-01-13T13:30:00.000Z'});
  for (const plans of [7, null, ['x'], {'Unemployment|2026-11': 'soon'}, {'Unemployment|2026-11': 7}, {'Unemployment|2026-11': ['2026-12-10T13:30:00.000Z']}, {Unemployment: '2026-12-10T13:30:00.000Z'}, {'GDP|2026-11': '2026-12-10T13:30:00.000Z'}]) {
    const {status, memory} = news(await us({calendar: refused, previous: withRecord(DEC10, {plans}), now: DEC11}));
    assert.deepEqual([status, memory.plans], ['quiet', {}], JSON.stringify(plans));
  }
});

// L's W90: October's consumer prices had taken the place of November's, without a word. No figure of a brief goes back.
test('no figure is older than in an earlier brief: such an answer waits, and the record keeps the newer period', async () => {
  const NEWER = {US: {yields: '2026-12-30', fedRange: '2026-12-31', stress: '2026-12-26', dollar: '2026-12-26', gold: '2026-12', oil: '2026-12', gdp: '2026-Q4', cpi: '2026-12', unemployment: '2026-12'},
    CN: {bond: '2026-12-30', yuan: '2026-12-30', gold: '2026-12', cpi: '2026-12', ppi: '2026-12', pmi: '2026-12', gdp: '2026', unemployment: '2026'}};
  // The figures of an ordinary day, as the helper has them: none but the marked one is behind the record.
  for (const [edition, now, last] of [['US', '2026-12-30T13:01:00.000Z', 'lastUs'], ['CN', '2026-12-30T08:31:00.000Z', 'lastCn']]) {
    const run = async newest => {
      const previous = lastBrief(Date.parse(now));
      previous.officialReleases.memory.newest = newest;
      return runFetch(edition, publishers(edition, Date.parse(now), {[last]: previous}), Date.parse(now));
    };
    const usual = await run(undefined), own = Object.fromEntries(Object.entries(usual.data.figures).map(([key, {at}]) => [key, at]));
    assert.deepEqual([Object.keys(own), news(usual).pending, news(usual).memory.newest], [Object.keys(NEWER[edition]), {}, {}]);
    assert.deepEqual([news(await run(own)).pending, news(await run(own)).memory.newest], [{}, own], 'the same period is no step back');
    for (const [key, at] of Object.entries(NEWER[edition])) {
      const newest = {...own, [key]: at}, {status, pending, gaps, memory} = news(await run(newest)), part = {gdp: 'BEA (GDP)', cpi: 'BLS (consumer prices)', unemployment: 'BLS (unemployment)'}[key];
      assert.deepEqual([pending, memory.newest], [{[key]: 'older'}, newest], edition + ' ' + key);
      // An old page of a publisher whose releases are listed proves no quiet day either.
      const open = edition === 'US' ? part : ['cpi', 'ppi', 'pmi'].includes(key) && 'National Bureau of Statistics';
      assert.deepEqual([gaps, status], open ? [[open], 'partial'] : [[], 'quiet'], edition + ' ' + key);
    }
    // What is no period, or one that was still to come, hides nothing.
    const {gold, ...rest} = own;
    for (const damage of ['broken', 7, '2027-06', null, [gold], '2026-13']) assert.deepEqual([news(await run({...own, gold: damage})).pending, news(await run({...own, gold: damage})).memory.newest], [{}, rest], JSON.stringify(damage));
    for (const damage of [7, ['2027'], 'soon']) assert.deepEqual([news(await run(damage)).pending, news(await run(damage)).memory.newest], [{}, {}], JSON.stringify(damage));
  }
  // A day, a month, a quarter and a year are each over on their last day. The survey of a month comes out up to 11 days before.
  const newest = {day: '2026-08-07', 'day to come': '2026-08-25', month: '2026-07', 'month to come': '2026-08', quarter: '2026-Q2', 'quarter to come': '2026-Q3', year: '2025', 'year to come': '2026'};
  assert.deepEqual(Object.keys(news(await us({previous: withRecord('2026-08-10T13:01:00.000Z', {newest}), now: '2026-08-11T13:01:00.000Z'})).memory.newest), ['day', 'month', 'quarter', 'year']);
});

test('the record of earlier briefs: without one the brief says so, and an unread day is named as a gap', async () => {
  const LOST = 'The record of earlier briefs could not be read, so a release may be missing or repeated.';
  // Neither address answers, the answer is no brief, or its step kept no record: a day back is the best guess.
  const kept = memory => ({generatedAt: DEC23, officialReleases: {memory}}), since = '2026-11-01T13:00:00.000Z', months = {Unemployment: 'Oct 2026', 'Consumer prices (CPI)': 'Oct 2026'};
  const usual = {calendar: planned('2026-10', '2026-11-13T13:30:00Z'), now: DEC24};   // October's figures are no news on such a day
  for (const previous of [refused, 'not a brief', null, {generatedAt: 'someday'}, kept(null), kept({since: 'x', shown: {}, months}), kept({since, months}), kept({since, shown: 7, months}), kept({since, shown: ['GDP|x'], months})]) {
    const run = await us({...usual, income: INCOME, previous});
    assert.deepEqual([sources(run), news(run).notes], [['BEA, Dec 23'], [LOST]]);
    assert.equal(news(await us({...usual, previous})).status, 'partial', 'no quiet day without a record');
    assert.equal(news(await us({income: INCOME, previous: follow(run, DEC24), now: DEC25})).status, 'quiet', 'the record starts again');
  }
  // The committed file is out of reach, and the website's copy answers.
  const served = await us({income: INCOME, previous: refused, served: withRecord(DEC23), now: DEC24});
  assert.deepEqual([sources(served), news(served).notes, failures(served).includes('Last published brief')], [['BEA, Dec 23'], [], true]);
  // The brief of the 24th went out as a post, and its file was never published: it may have listed this one.
  const gap = await us({income: INCOME, census: [HOMES.replace('Wed, 23 Dec', 'Thu, 24 Dec')], previous: withRecord(DEC23), now: DEC25});
  assert.deepEqual(sources(gap), ['BEA, Dec 23 (may repeat an earlier post)', 'Census Bureau, Dec 24']);
});

// L's W83: a damaged record is a doubt, and no proof that an earlier brief missed a release.
test('a damaged part of the record: the brief says so, repeats nothing it had, and claims nothing it cannot know', async () => {
  const DAMAGED = 'A part of the record of earlier briefs could not be read, so a release may be missing or repeated.';
  const key = 'Personal income and spending|November 2026', income = {income: INCOME};
  // The income release was listed on the 24th, and the time of that brief is no longer readable.
  for (const time of ['not-a-time', '2027-05-01T00:00:00.000Z', '2026-12-24T13:02:00.000Z', 'on 2026-12-24', 'before', '', 7, {}, ['2026-12-24T13:01:00.000Z']]) {
    const run = await us({...income, previous: withRecord(DEC24, {shown: {[key]: time, 'GDP|z': '2026-12-01T13:01:00.000Z'}}), now: DEC25});
    assert.deepEqual([news(run).status, news(run).items, news(run).notes[1]], ['partial', [], DAMAGED], JSON.stringify(time));
    // Its entry stays, in good form again, so it troubles no later run. It says that its time is lost, and makes none up (W90).
    const kept = {[key]: 'before ' + DEC24, 'GDP|z': '2026-12-01T13:01:00.000Z'};
    assert.deepEqual(news(run).memory.shown, kept);
    const next = await us({...income, previous: follow(run, DEC25), now: DEC26});
    assert.deepEqual([news(next).status, news(next).memory.shown], ['quiet', kept]);
    assert.deepEqual(news(await us({...income, previous: withRecord(DEC24, {shown: {[key]: time}}), now: '2026-12-24T14:00:00Z'})).items, [], 'nor does a second run list it again');
    // It leaves the record 150 days later, like the others.
    for (const [now, left] of [['2027-05-23T13:00:00.000Z', {[key]: 'before ' + DEC24}], ['2027-05-23T13:01:00.000Z', {}]]) assert.deepEqual(news(await us({previous: withRecord('2027-05-22T13:01:00.000Z', {shown: kept}), now})).memory.shown, left);
  }
  // A release that is not on such a record, from before the last brief, may have been on it.
  const other = await us({...income, previous: withRecord(DEC24, {shown: {'GDP|x': 'yesterday'}}), now: DEC25});
  assert.deepEqual([sources(other), news(other).notes], [['BEA, Dec 23 (may repeat an earlier post)'], [DAMAGED]]);
  // One from after the last brief cannot have been.
  assert.deepEqual(sources(await us({census: [HOMES], previous: withRecord(DEC23, {shown: {'GDP|x': 'yesterday'}}), now: DEC24})), ['Census Bureau, Dec 23']);
  // The months of the labour figures belong to the record.
  for (const months of [{'Consumer prices (CPI)': 7, Unemployment: 'Oct 2026'}, undefined, ['Oct 2026']]) {
    const previous = withRecord(DEC23, {since: '2026-12-01T13:00:00.000Z'});
    previous.officialReleases.memory.months = months;
    const run = await us({calendar: planned('2026-10', '2026-11-13T13:30:00Z'), census: [HOMES], previous, now: DEC24});
    assert.deepEqual([news(run).notes, news(run).memory.months], [[DAMAGED, CENSUS_NOTE], {Unemployment: 'Oct 2026', 'Consumer prices (CPI)': 'Oct 2026'}]);
  }
  // China's bureau gives the day alone, so its release of the last brief's own day is in doubt as well.
  const homes = ['2026-12-28', '2026年11月份70个大中城市商品住宅销售价格变动情况'];
  const late = await china({rows: [homes], previous: withRecord(MONDAY, {shown: {'Retail sales|November 2026': 'x'}}), now: TUESDAY});
  assert.deepEqual([sources(late), news(late).notes], [['National Bureau of Statistics, Dec 28 (may repeat an earlier post)'], [DAMAGED]]);
});

test('the first brief of this kind starts from the one before it, and the record stays short', async () => {
  // The brief before it was written on the 24th, after the day of this release: that is older than the list.
  assert.equal(news(await us({income: INCOME, previous: before('2026-12-24T14:00:00Z'), now: DEC25})).status, 'quiet');
  assert.deepEqual(news(await us({income: INCOME, previous: before(DEC23), now: DEC24})).memory, {since: DEC23, shown: {'Personal income and spending|November 2026': DEC24},
    months: {'Consumer prices (CPI)': 'Oct 2026', Unemployment: 'Oct 2026'}, days: {[DEC24]: []}, plans: {}, newest: {}});
  // After 150 days an entry is dropped, and its release is too old to come back.
  const shown = {'Personal income and spending|November 2026': DEC24, 'Retail sales|June 2026': '2026-07-18T12:01:00.000Z'};
  const later = await us({income: INCOME, previous: withRecord('2027-01-05T13:01:00Z', {shown}), now: '2027-01-06T13:01:00Z'});
  assert.deepEqual(Object.keys(news(later).memory.shown), ['Personal income and spending|November 2026']);
  const summer = await us({income: {...INCOME, next: 'June 25, 2027'}, previous: withRecord('2027-06-05T13:01:00Z', {shown}), now: '2027-06-06T13:01:00Z'});
  assert.deepEqual([news(summer).status, news(summer).memory.shown], ['quiet', {}]);
});

// ---- China ----
const PROFITS = ['2026-12-27', '2026年1—11月份全国规模以上工业企业利润增长14.8%'];
const PROFITS_PAGE = {t20261227_1: releasePage('2026/12/27 09:30', '1—11月份，全国规模以上工业企业实现利润总额 70000 亿元，同比增长 14.8% （按可比口径计算）。')};
const PROFITS_CARD = ['National Bureau of Statistics, Dec 27', 'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.'];
const FRIDAY = '2026-12-25T08:31:00.000Z', MONDAY = '2026-12-28T08:31:00.000Z', TUESDAY = '2026-12-29T08:31:00.000Z', WEDNESDAY = '2026-12-30T08:31:00.000Z';
// One release of the bureau with its page, in the brief of its own day.
const daysBefore = (day, days) => new Date(Date.parse(day + 'T08:31:00Z') - days * 86400000).toISOString();
const onDay = (day, title, page, more = {}) => china({rows: [[day, title]], releases: page === undefined ? {} : {['t' + day.replaceAll('-', '') + '_1']: page},
  previous: withRecord(daysBefore(day, 1), {since: daysBefore(day, 30)}), now: daysBefore(day, 0), ...more});
const dec15 = (title, page, more) => onDay('2026-12-15', title, page, more);

test('China: the bureau\'s titles become fixed English sentences with their figure and period', async () => {
  const cases = [
    ['2026-12-27', PROFITS[1], '1—11月份，全国规模以上工业企业实现利润总额 74548.5 亿元，同比增长 14.8% （按可比口径计算）。',
      'Profits at larger industrial firms rose 14.8% from a year earlier in January–November 2026.'],
    ['2026-01-27', '2025年全国规模以上工业企业利润增长0.6%', '2025年，全国规模以上工业企业实现利润总额 73982.0 亿元，比上年增长 0.6% 。', 'Profits at larger industrial firms rose 0.6% from a year earlier in 2025.'],
    ['2026-12-15', '2026年11月份规模以上工业增加值增长4.6%', '11月份，规模以上工业增加值同比 实际 增长 4.6% （均为扣除价格因素的实际增长率）。从环比看，11月份，规模以上工业增加值比上月增长 0.44% 。',
      'Industrial output rose 4.6% from a year earlier in November 2026.'],
    ['2026-12-15', '2026年1—11月份社会消费品零售总额增长1%', '1—11月份，社会消费品零售总额 456000 亿元，同比增长 1% 。', 'Retail sales rose 1.0% from a year earlier in January–November 2026.'],
    ['2026-07-15', '2026年上半年社会消费品零售总额增长1.3%', '上半年，社会消费品零售总额 245000 亿元，比上年同期增长 1.3% 。', 'Retail sales rose 1.3% from a year earlier in the first half of 2026.'],
    ['2026-01-19', '2025年12月份社会消费品零售总额下降0.9%', '12月份，社会消费品零售总额 45136 亿元，同比下降 0.9% 。', 'Retail sales fell 0.9% from a year earlier in December 2025.'],
    ['2026-12-15', '2026年11月份社会消费品零售总额增长0.0%', '11月份，社会消费品零售总额 43898 亿元，同比增长 0.0% 。', 'Retail sales were unchanged from a year earlier in November 2026.'],
    // These state their basis themselves, or name a share instead of a change.
    ['2026-03-16', '2026年1—2月份全国固定资产投资同比增长1.8%', '', 'Fixed-asset investment rose 1.8% from a year earlier in January–February 2026.'],
    ['2026-10-20', '2026年三季度全国规模以上工业产能利用率为73.1%', '', 'Industrial firms used 73.1% of their capacity in the third quarter of 2026.'],
    ['2026-12-15', '2026年11月份70个大中城市商品住宅销售价格变动情况', '', 'Home prices in 70 cities, November 2026: released; see the publisher\'s page for the figures.'],
  ];
  for (const [day, title, text, sentence] of cases) {
    const run = await onDay(day, title, releasePage(day.replaceAll('-', '/') + ' 10:00', text)), [{publisher, published, url}] = news(run).items;
    assert.deepEqual([publisher, published, sentences(run)], ['National Bureau of Statistics', day + 'T02:00:00.000Z', [sentence]], title);
    assert.equal(url, 'https://www.stats.gov.cn/sj/zxfb/' + day.slice(0, 7).replace('-', '') + '/t' + day.replaceAll('-', '') + '_1.html');
  }
});

// L's W83: the figure belongs to one subject, one period and one basis, and all three stand together in the text.
test('China: a change is called one from a year earlier only where the bureau says so, of this subject and this period', async () => {
  const retail = '2026年11月份社会消费品零售总额', total = '11月份，社会消费品零售总额 41000 亿元，';
  const generic = 'Retail sales, November 2026: released; see the publisher\'s page for the figures.';
  const fell = 'Retail sales fell 0.3% from a year earlier in November 2026.', rose = 'Retail sales rose 1.3% from a year earlier in November 2026.';
  const cases = [
    ['下降0.3%', total + '同比 下降 0.3% 。', fell], ['同比下降0.3%', total + '同比下降0.3%。', fell], ['下降0.3%', '2026年' + total + '同比下降0.3%。', fell],
    ['同比下降0.3%', '', fell],                                            // the title itself names the basis
    // A title may give the change on the month before. The text settles it, and the one on the year is shown.
    ['下降0.3%', '11月份，社会消费品零售总额环比下降0.3%，同比增长1.3%。其中，餐饮收入同比下降0.3%。', rose], ['下降0.3%', total + '比上月下降0.3%，同比增长1.3%。', rose],
    ['环比下降0.3%', total + '同比增长1.3%。', rose], ['同比增长1.3%环比下降0.3%', total + '同比增长1.3%。', rose], ['降幅收窄', total + '同比下降0.3%。', fell],
    // No basis, another basis, or the change at current prices, which is another figure.
    ['环比下降0.3%', '11月份，社会消费品零售总额环比下降0.3%。', generic], ['下降0.3%', '11月份，社会消费品零售总额下降0.3%。', generic], ['下降0.3%', total + '同比名义下降0.3%。', generic],
    ['同比增长1.3%环比下降0.3%', '', generic], ['环比下降0.3%同比增长1.3%', '', generic], ['降幅收窄', '', generic],
    // Another subject has that very change, alone or beside this one.
    ['下降0.3%', '11月份，餐饮收入 5000 亿元，同比下降0.3%。', generic], ['下降0.3%', total + '同比增长1.3%。其中，餐饮收入同比下降0.3%。', generic],
    ['下降0.3%', total + '其中，餐饮收入同比下降0.3%。', generic], ['下降0.3%', '11月份，除汽车以外的社会消费品零售总额 36000 亿元，同比下降0.3%。', generic],
    // Another period has it.
    ['下降0.3%', '1—11月份，社会消费品零售总额 450000 亿元，同比下降0.3%。', generic], ['下降0.3%', '10月份，社会消费品零售总额 41000 亿元，同比下降0.3%。', generic],
    ['下降0.3%', '211月份，社会消费品零售总额 41000 亿元，同比下降0.3%。', generic],
    // The title and the text disagree, or the text does with itself.
    ['同比下降0.3%', total + '同比增长1.3%。', generic], ['同比下降0.3%', total + '环比下降0.3%，同比增长1.3%。', generic], ['下降0.3%', total + '同比下降0.3%。' + total + '同比增长1.3%。', generic],
    // The text is about another year: then the title's period is in doubt as well.
    ['同比下降0.3%', '2025年' + total + '同比下降0.3%。', 'Retail sales: released; see the publisher\'s page for the figures.'],
  ];
  for (const [words, text, sentence] of cases) {
    const run = await dec15(retail + words, releasePage('2026/12/15 10:00', text));
    assert.deepEqual(sentences(run), [sentence], words + ' / ' + text);
    assert.deepEqual(Object.keys(news(run).memory.shown), ['Retail sales|November 2026'], 'the figure is no part of what identifies it');
  }
  // Without its page the bare change stays out.
  const unread = await dec15(retail + '增长1.3%');
  assert.deepEqual([sentences(unread), failures(unread).at(-1)], [[generic], 'Retail sales release']);
  // The change up to November and the one of November stand apart.
  const range = '2026年1—11月份社会消费品零售总额增长1.3%', whole = '1—11月份，社会消费品零售总额 450000 亿元，同比增长1.3%。';
  assert.deepEqual(sentences(await dec15(range, releasePage('2026/12/15 10:00', whole + total + '同比下降0.3%。'))), ['Retail sales rose 1.3% from a year earlier in January–November 2026.']);
  assert.deepEqual(sentences(await dec15(range, releasePage('2026/12/15 10:00', total + '同比增长1.3%。'))), ['Retail sales, January–November 2026: released; see the publisher\'s page for the figures.']);
  // So do the third quarter and the first three.
  const third = text => onDay('2026-10-20', '2026年三季度社会消费品零售总额增长1.3%', releasePage('2026/10/20 10:00', text));
  assert.deepEqual(sentences(await third('前三季度，社会消费品零售总额 367000 亿元，同比增长1.3%。')), ['Retail sales, the third quarter of 2026: released; see the publisher\'s page for the figures.']);
  assert.deepEqual(sentences(await third('三季度，社会消费品零售总额 122000 亿元，同比增长1.3%。')), ['Retail sales rose 1.3% from a year earlier in the third quarter of 2026.']);
});

// L's W83: "12月份" on 15 January is the December that has just ended.
test('China: a title without a year is about the period that had just ended, and none is taken that is not over', async () => {
  const retail = '社会消费品零售总额同比增长1.0%', sentence = 'Retail sales rose 1.0% from a year earlier in ';
  const cases = [
    ['2027-01-15', '12月份' + retail, 'December 2026'], ['2027-01-15', '1—12月份' + retail, 'January–December 2026'], ['2027-01-15', '四季度' + retail, 'the fourth quarter of 2026'],
    ['2026-12-31', '12月份' + retail, 'December 2026'], ['2026-07-15', '上半年' + retail, 'the first half of 2026'], ['2026-10-20', '前三季度' + retail, 'the first three quarters of 2026'],
    ['2027-01-27', '1月份' + retail, 'January 2027'], ['2027-03-16', '1—2月份' + retail, 'January–February 2027'],
    ['2027-01-15', '2026年12月份' + retail, 'December 2026'], ['2027-01-15', '2026年' + retail, '2026'],
  ];
  for (const [day, title, period] of cases) {
    const [release] = news(await onDay(day, title, '')).items;
    assert.deepEqual([release.period, release.text], [period, sentence + period + '.'], day + ' ' + title);
  }
  // Months ahead, a year ahead, a span of long ago without its year, and no period at all: neither period nor figure.
  for (const [day, title] of [['2026-12-15', '2027年11月份' + retail], ['2026-12-15', '2026年' + retail], ['2026-12-15', '2026年四季度' + retail], ['2026-12-15', '3月份' + retail], ['2027-01-15', retail]]) {
    const run = await onDay(day, title, '');
    assert.deepEqual(news(run).items.map(({period, text}) => [period, text]), [[null, 'Retail sales: released; see the publisher\'s page for the figures.']], title);
    // Its own page identifies it, so the next brief does not list it again.
    assert.deepEqual(Object.keys(news(run).memory.shown), ['Retail sales|t' + day.replaceAll('-', '') + '_1']);
  }
  // The day in the release's address is the day it was made. A later day on the list changes neither its period nor what it is.
  const gdp = '前三季度经济运行总体平稳高质量发展取得新成效', first = await onDay('2026-10-20', gdp, '');
  const again = await china({rows: [['2027-01-15', gdp, 't20261020_1']], previous: follow(first, '2027-01-14T08:31:00Z'), now: '2027-01-15T08:31:00Z'});
  assert.deepEqual([Object.keys(news(first).memory.shown), news(again).status], [['GDP|the first three quarters of 2026'], 'quiet']);
  const unseen = await china({rows: [['2027-01-15', gdp, 't20261020_1']], previous: withRecord('2027-01-14T08:31:00Z'), now: '2027-01-15T08:31:00Z'});
  assert.deepEqual(news(unseen).items.map(({period}) => period), ['the first three quarters of 2026']);
});

test('China: a release that is given a new date is not listed again', async () => {
  const monday = await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: before(FRIDAY), now: MONDAY});
  const next = {releases: PROFITS_PAGE, previous: follow(monday, MONDAY), now: TUESDAY};
  // At its own address, or at another: the same statistic of the same period is the same release.
  for (const id of ['t20261227_1', 't20261229_9']) assert.equal(news(await china({...next, rows: [['2026-12-29', PROFITS[1], id]]})).status, 'quiet');
  // An old one that comes back after the record has forgotten it is no news.
  const old = await china({rows: [['2027-06-08', PROFITS[1], 't20261227_1']], releases: PROFITS_PAGE, previous: follow(monday, '2027-06-07T08:31:00Z'), now: '2027-06-08T08:31:00Z'});
  assert.deepEqual([news(old).status, news(old).memory.shown], ['quiet', {}]);
});

test('China: a figure that stands only on the release\'s page is read there, and never guessed', async () => {
  const cases = [
    ['2026-12-15', '2026年1—11月份全国固定资产投资基本情况', '2026 年 1 — 11 月份，全国固定资产投资（不含农户） 404567 亿元， 同比下降 8.9% 。其中，民间固定资产投资同比下降 9.9% 。',
      'Fixed-asset investment fell 8.9% from a year earlier in January–November 2026.', 'Fixed-asset investment, January–November 2026'],
    ['2026-01-19', '2025年全国房地产市场基本情况', '2025 年，全国房地产开发投资 82788 亿元，比上年下降 17.2% ；其中，住宅投资下降 16.3% 。',
      'Property development investment fell 17.2% from a year earlier in 2025.', 'Property development investment, 2025'],
    ['2026-10-20', '前三季度经济运行总体平稳高质量发展取得新成效', '国内生产总值：初步核算，前三季度国内生产总值 1071071 亿元，按不变价格计算，同比增长 4.6% 。分季度看，一季度国内生产总值同比增长 5.0% 。',
      'GDP rose 4.6% from a year earlier in the first three quarters of 2026.', 'GDP, the first three quarters of 2026'],
    ['2026-01-19', '2025年经济发展向新向优预期目标圆满实现', '初步核算，全年国内生产总值 1401879 亿元，按不变价格计算，比上年增长 5.0% 。分季度看，四季度增长 4.5% 。', 'GDP rose 5.0% from a year earlier in 2025.', 'GDP, 2025'],
  ];
  for (const [day, title, text, sentence, name] of cases) {
    const page = words => releasePage(day.replaceAll('-', '/') + ' 10:00', words);
    assert.deepEqual(sentences(await onDay(day, title, page(text))), [sentence]);
    // The last pages state the change of one part only, in the next sentence or in the same one.
    const total = text.slice(0, text.indexOf('亿元') + 2);
    for (const answer of [undefined, '<p>页面维护中</p>', page(total + '。其中，民间投资同比下降 9.9% 。'), page(total + '，其中民间投资同比下降 9.9% 。')]) {
      const run = await onDay(day, title, answer);
      assert.deepEqual(sentences(run), [name + ': released; see the publisher\'s page for the figures.']);
      assert.equal(failures(run).filter(source => source.endsWith(' release')).length, 1);
    }
  }
});

test('China: prices and the PMI are the brief\'s own figures, and only for the month the title names', async () => {
  const pmi = ['2026-12-09', '2026年11月中国采购经理指数运行情况', 'pmi'];
  const survey = month => releasePage('2026/12/09 09:30', month + '月份，制造业采购经理指数（PMI）为49.4%，比上月上升0.1个百分点。', month + '月份，非制造业商务活动指数为49.7%。');
  const releases = {pmi: survey(11)}, request = {releases, previous: withRecord('2026-12-08T01:00:00Z'), now: '2026-12-09T08:31:00Z'};
  const run = await china({...request, rows: [['2026-12-09', '2026年11月份居民消费价格同比上涨0.6%', 'cpi'], ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨5.3%环比下降0.3%', 'ppi'],
    ['2026-12-08', '2026年10月份工业生产者出厂价格同比上涨5.7%环比上涨0.2%', 'old'], pmi]});
  assert.deepEqual(sentences(run), ['Consumer prices (CPI) rose 0.6% from a year earlier in November 2026.', 'Factory-gate prices (PPI) rose 5.3% from a year earlier in November 2026.',
    'Factory-gate prices (PPI), October 2026: released; see the publisher\'s page for the figures.',
    'The manufacturing PMI was 49.4 in November 2026, the non-manufacturing index 49.7.'], 'October never carries November\'s figure');
  assert.equal(new Set(Object.keys(news(run).memory.shown)).size, 4, 'each is on record by itself');
  // October's survey under November's title is no figure of either month, and the release is named without one (W90).
  assert.deepEqual(sentences(await china({...request, releases: {pmi: survey(10)}, rows: [pmi]})), ['Manufacturing PMI, November 2026: released; see the publisher\'s page for the figures.']);
  // The brief's figure of January is not the one of January and February together.
  const spring = await china({rows: [['2027-03-09', '2027年1—2月份居民消费价格变动情况', 'both'], ['2027-02-09', '2027年1月份居民消费价格同比上涨0.6%', 'cpi']],
    previous: withRecord('2027-03-08T08:31:00Z'), now: '2027-03-09T08:31:00Z'});
  assert.equal(sentences(spring)[0], 'Consumer prices (CPI), January–February 2027: released; see the publisher\'s page for the figures.');
});

test('China: the release\'s page gives its time, and without one only the day is known', async () => {
  const at = async time => news(await dec15('2026年11月份70个大中城市商品住宅销售价格变动情况', time && releasePage(time))).items.map(({from, published}) => [from, published]);
  assert.deepEqual(await at('2026/12/15 09:30'), [['National Bureau of Statistics, Dec 15', '2026-12-15T01:30:00.000Z']]);
  // A page about another day proves nothing.
  for (const time of [undefined, '2026/12/14 09:30', '2026/12/15 25:99']) assert.deepEqual(await at(time), [['National Bureau of Statistics, Dec 15', '2026-12-15']]);
});

test('China: a weekend release appears once, in Monday\'s brief, and the rest of the list is left out', async () => {
  const other = ['2026-12-28', '2026年12月中旬流通领域重要生产资料市场价格变动情况'];
  const rows = [other, PROFITS, ['2026-12-25', '2025年经济发展新动能指数增长12.5%'], ['2026-12-25', '11月份国民经济延续稳中有进发展态势'], ['2026-12-25', '2026年前三季度居民收入和消费支出情况']];
  const monday = await china({rows, releases: PROFITS_PAGE, previous: before(FRIDAY), now: MONDAY});
  assert.deepEqual(cards(monday), [PROFITS_CARD]);
  // Pushed to the list's second page, it is still found.
  const pages = [listing(other), listing(...rows)];
  assert.deepEqual(cards(await china({pages, releases: PROFITS_PAGE, previous: before(FRIDAY), now: MONDAY})), [PROFITS_CARD]);
  const tuesday = await china({rows, releases: PROFITS_PAGE, previous: follow(monday, MONDAY), now: TUESDAY});
  assert.deepEqual(news(tuesday), {status: 'quiet', checked: ['National Bureau of Statistics'], gaps: [], pending: {}, notes: ['None. Checked: National Bureau of Statistics.'], items: [],
    memory: {...news(monday).memory, days: {[MONDAY]: [], [TUESDAY]: []}}});
  assert.ok(!tuesday.asked.some(url => url.includes('t20261227')), 'its page is not read again');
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
      assert.deepEqual([news(monday).status, news(monday).gaps, news(monday).notes], ['failed', ['National Bureau of Statistics'], ['None listed: no publisher could be read.']]);
      assert.deepEqual(news(monday).memory.shown, {}, 'nothing is marked as shown');
      const tuesday = await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: follow(monday, MONDAY), now: TUESDAY});
      assert.deepEqual(cards(tuesday), [[PROFITS_CARD[0] + ' (missed by the last brief)', PROFITS_CARD[1]]]);
      assert.equal(news(await china({rows: [PROFITS], releases: PROFITS_PAGE, previous: follow(tuesday, TUESDAY), now: WEDNESDAY})).status, 'quiet');
    }
  }
  // One row without a day among others is named, and is no quiet day.
  const undated = listing(PROFITS, ['2026-05-18', '2026年1—4月份社会消费品零售总额增长1.9%']).replace('2026-12-27', '');
  const gap = await china({pages: [undated], previous: withRecord(FRIDAY), now: MONDAY});
  assert.deepEqual([news(gap).status, news(gap).notes[1]], ['partial', 'Left out, without a readable date or period: Profits at larger industrial firms.']);
});

// Our calendar has the days of the bureau's prices and of its PMI, so a list without one that was due is no quiet day.
const PRICES_DAY = '2026-12-09T08:31:00.000Z', DAY_BEFORE = '2026-12-08T08:31:00.000Z', DAY_AFTER = '2026-12-10T08:31:00.000Z';
const planOf = (id, utc) => ({id, utc}), PMI_PLAN = planOf('cn-pmi-2026-11', '2026-11-30T01:30:00Z'), PRICES_PLAN = planOf('cn-cpi-ppi-2026-11', '2026-12-09T01:30:00Z'), NEXT_PLAN = planOf('cn-cpi-ppi-2026-12', '2027-01-09T01:30:00Z');
const OCTOBER_LIST = [['2026-11-30', '2026年11月中国采购经理指数运行情况', 'pmi'], ['2026-11-09', '2026年10月份居民消费价格同比上涨0.5%', 'cpi10'], ['2026-11-09', '2026年10月份工业生产者出厂价格同比上涨5.7%环比上涨0.2%', 'ppi10']];
const NOVEMBER_LIST = [['2026-12-09', '2026年11月份居民消费价格同比上涨0.6%', 'cpi11'], ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨5.3%环比下降0.3%', 'ppi11'], ...OCTOBER_LIST];
const BUREAU = 'National Bureau of Statistics', PRICES_GAP = BUREAU + ' (consumer prices, producer prices)', PRICES_DUE = 'Due on Dec 9, but not found at the publisher yet: ' + PRICES_GAP + '.';
// The last brief, which had October's prices, and November's survey.
const PRICES_HAD = {'Consumer prices (CPI)|October 2026': '2026-11-09T08:31:00.000Z', 'Factory-gate prices (PPI)|October 2026': '2026-11-09T08:31:00.000Z'}, SURVEY_HAD = {'Manufacturing PMI|November 2026': '2026-11-30T08:31:00.000Z'};
const recordOf = ({at = DAY_BEFORE, shown, ...more} = {}) => withRecord(at, {shown: {...PRICES_HAD, ...SURVEY_HAD, ...shown}, ...more});
const chinaList = (rows, {plans = [PMI_PLAN, PRICES_PLAN, NEXT_PLAN], previous = recordOf(), now = PRICES_DAY, ...more} = {}) => china({rows, calendar: {events: plans}, previous, now, ...more});
const openOf = run => [news(run).gaps, news(run).pending];

test('China: a release that was due and is not in the bureau\'s list is named, and no older figure stands in for it', async () => {
  const run = await chinaList(OCTOBER_LIST), waiting = {cpi: 'due', ppi: 'due'};
  assert.deepEqual([news(run).status, ...openOf(run)], ['partial', [PRICES_GAP], waiting]);
  assert.deepEqual(news(run).notes, ['None found. Checked: ' + BUREAU + ' (manufacturing PMI, other statistics).', PRICES_DUE]);
  assert.deepEqual([run.data.figures.cpi.at, run.asked.filter(url => url.endsWith('/calendar.json')).length], ['2026-10', 1], 'the fetch found October\'s, and our calendar is read once');
  const {message, payload} = briefOf('CN', run, {now: PRICES_DAY});
  assert.deepEqual([payload.figures.cpi, payload.figures.ppi, payload.health.missing.filter(name => name.endsWith('prices'))], [undefined, undefined, ['consumer prices', 'producer prices']]);
  assert.ok(message.includes(PRICES_DUE));
  // Once they are there, they are listed and nothing is open. What the bureau has planned next stays on record.
  const NEXT = {'Consumer prices (CPI)|2026-12': '2027-01-09T01:30:00.000Z', 'Factory-gate prices (PPI)|2026-12': '2027-01-09T01:30:00.000Z'};
  const DUE = {'Consumer prices (CPI)|2026-11': '2026-12-09T01:30:00.000Z', 'Factory-gate prices (PPI)|2026-11': '2026-12-09T01:30:00.000Z'};
  assert.deepEqual(news(run).memory.plans, {...DUE, ...NEXT});
  const after = await chinaList(NOVEMBER_LIST, {previous: follow(run, PRICES_DAY), now: DAY_AFTER});
  assert.deepEqual([names(after), ...openOf(after), news(after).memory.plans], [['Consumer prices (CPI)', 'Factory-gate prices (PPI)'], [], {}, NEXT]);
  // On time, or before the hour, nothing is missing. A minute later it is.
  assert.deepEqual(openOf(await chinaList(NOVEMBER_LIST)), [[], {}]);
  for (const [now, open] of [['2026-12-09T01:29:59Z', [[], {}]], ['2026-12-09T01:30:00Z', [[PRICES_GAP], waiting]]]) assert.deepEqual(openOf(await chinaList(OCTOBER_LIST, {now})), open, now);
  // One of the two, the survey alone, and all three.
  const [cpi, ppi] = NOVEMBER_LIST, [, ...prices] = OCTOBER_LIST, previous = withRecord(DAY_BEFORE, {shown: PRICES_HAD}), open = async rows => news(await chinaList(rows, {previous})).gaps;
  assert.deepEqual(await open([cpi, ...OCTOBER_LIST]), [BUREAU + ' (producer prices)']);
  assert.deepEqual(await open([ppi, ...OCTOBER_LIST]), [BUREAU + ' (consumer prices)']);
  assert.deepEqual(await open([cpi, ppi, ...prices]), [BUREAU + ' (manufacturing PMI)']);
  const all = await chinaList(prices, {previous});
  assert.deepEqual([news(all).gaps, news(all).notes.slice(1)], [[BUREAU + ' (consumer prices, producer prices, manufacturing PMI)'],
    ['Due on Nov 30, but not found at the publisher yet: ' + BUREAU + ' (manufacturing PMI).', PRICES_DUE]]);
  // One gap, and a line for each of its two days: the page's file passes the gate.
  assert.deepEqual(validateBrief(briefOf('CN', all, {now: PRICES_DAY}).payload, {edition: 'CN', now: Date.parse(PRICES_DAY)}).errors, []);
});

test('China: what counts as due, and what does not', async () => {
  const open = async (rows, options) => news(await chinaList(rows, options)).gaps, kept = {plans: {'Consumer prices (CPI)|2026-11': '2026-12-09T01:30:00.000Z'}};
  // Without the calendar the record tells. The calendar drops a plan a week after its day, and the release is still due.
  for (const answer of [refused, 'not a calendar', {}, {events: []}, {events: 7}]) {
    assert.deepEqual(await open(OCTOBER_LIST, {calendar: answer, previous: recordOf(kept)}), [BUREAU + ' (consumer prices)'], JSON.stringify(answer));
    assert.deepEqual(await open(OCTOBER_LIST, {calendar: answer}), [], 'without a plan nothing is due');
  }
  assert.deepEqual(await open(OCTOBER_LIST, {plans: [NEXT_PLAN], previous: recordOf({at: '2026-12-16T08:31:00.000Z', ...kept}), now: '2026-12-17T08:31:00Z'}), [BUREAU + ' (consumer prices)']);
  // One that the calendar should still have was taken back.
  assert.deepEqual(await open(OCTOBER_LIST, {plans: [NEXT_PLAN], previous: recordOf(kept)}), []);
  // A moved day counts by the calendar's new one.
  assert.deepEqual(await open(OCTOBER_LIST, {plans: [planOf('cn-cpi-ppi-2026-11', '2026-12-11T01:30:00Z')], previous: recordOf(kept)}), []);
  // An earlier brief has listed it, so it is out, whatever the list shows. So is one whose title gives no month, and one before a newer month.
  const shown = {'Consumer prices (CPI)|November 2026': DAY_BEFORE, 'Factory-gate prices (PPI)|November 2026': null};
  assert.deepEqual(await open(OCTOBER_LIST, {previous: recordOf({shown})}), []);
  // So it is when one has listed a later month. An entry without a month, or of another figure, says nothing of it.
  assert.deepEqual(await open(OCTOBER_LIST, {previous: recordOf({shown: {'Consumer prices (CPI)|December 2026': DAY_BEFORE, 'Factory-gate prices (PPI)|January 2027': null}})}), []);
  const nothing = {'Consumer prices (CPI)|https://www.stats.gov.cn/sj/zxfb/202612/t20261208_7.html': DAY_BEFORE, 'Factory-gate prices (PPI)': DAY_BEFORE, 'Manufacturing PMI|December 2026': DAY_BEFORE};
  assert.deepEqual(await open(OCTOBER_LIST, {previous: recordOf({shown: nothing})}), [PRICES_GAP]);
  const nameless = await chinaList([['2026-12-09', '居民消费价格同比上涨0.6%', 't20261209_7'], NOVEMBER_LIST[1], ...OCTOBER_LIST]);
  assert.deepEqual([news(nameless).gaps, sentences(nameless)[0]], [[], 'Consumer prices (CPI): released; see the publisher\'s page for the figures.']);
  assert.deepEqual(await open([NOVEMBER_LIST[1], ['2026-12-08', '居民消费价格同比上涨0.6%', 't20261208_7'], ...OCTOBER_LIST]), [BUREAU + ' (consumer prices)'], 'one from before that day');
  assert.deepEqual(await open([['2027-01-09', '2026年12月份居民消费价格同比上涨0.7%', 'cpi12'], NOVEMBER_LIST[1], ...OCTOBER_LIST], {previous: recordOf({at: '2027-01-11T08:31:00.000Z', ...kept}), now: '2027-01-12T08:31:00Z', plans: []}), []);
  // One dated after today is not out yet.
  assert.deepEqual(await open(NOVEMBER_LIST.map(([day, ...rest]) => [day === '2026-12-09' ? '2026-12-10' : day, ...rest])), [PRICES_GAP]);
  // A list that was not read, or is older than what an earlier brief had, is named as that. The plans stay on record.
  const unread = await chinaList([], {pages: [refused]}), older = await chinaList(OCTOBER_LIST, {previous: recordOf({newest: {cpi: '2026-11'}})});
  assert.deepEqual([news(unread).status, news(unread).gaps, Object.keys(news(unread).memory.plans).length], ['failed', [BUREAU], 4]);
  assert.deepEqual([news(older).gaps, news(older).pending, news(older).notes[1]], [[BUREAU], {cpi: 'older'}, HELD_BACK + BUREAU + '.']);
  // A damaged entry of the calendar is none.
  for (const damaged of [null, {}, planOf('cn-cpi-ppi-2026-11', 'soon'), planOf('cn-cpi-ppi-', PRICES_PLAN.utc), planOf('cn-cpi-ppi-someday', PRICES_PLAN.utc), planOf(7, PRICES_PLAN.utc)]) {
    const run = await chinaList(OCTOBER_LIST, {plans: [NEXT_PLAN, damaged]});
    assert.deepEqual([news(run).gaps, Object.keys(news(run).memory.plans).length], [[], 2], JSON.stringify(damaged));
  }
});

test('China: a full day is listed whole, and a run short of time still names each release', async () => {
  const titles = ['2026年11月份70个大中城市商品住宅销售价格变动情况', '2026年1—11月份全国房地产市场基本情况', '2026年1—11月份全国固定资产投资基本情况', '2026年1—11月份社会消费品零售总额增长1.0%', '2026年11月份规模以上工业增加值增长4.6%'];
  const rows = titles.map((title, i) => ['2026-12-15', title, 'r' + i]);
  const releases = Object.fromEntries(rows.map(([, , id]) => [id, releasePage('2026/12/15 10:00',
    '1—11月份，全国房地产开发投资同比下降16.1%。1—11月份，全国固定资产投资（不含农户）同比下降2.7%。1—11月份，社会消费品零售总额同比增长1.0%。11月份，规模以上工业增加值同比实际增长4.6%。')]));
  const request = {rows, releases, previous: withRecord('2026-12-14T08:31:00Z'), now: '2026-12-15T08:31:00Z'};
  const run = await china(request);
  assert.deepEqual(news(run).items.map(({name, text}) => [name, / (rose|fell) /.test(text)]), [['Industrial output', true], ['Retail sales', true], ['Fixed-asset investment', true],
    ['Property development investment', true], ['Home prices in 70 cities', false]]);
  // From the next brief on, nothing more is read.
  assert.ok(!(await china({...request, previous: follow(run, '2026-12-15T08:31:00Z'), now: '2026-12-16T08:31:00Z'})).asked.some(url => url.includes('/202612/r')));
  // A page that fails is asked once more. A second failure leaves the release named, without its figure.
  const slow = new Error('timeout of 20000ms exceeded'), page = releases.r3;
  for (const [answers, asked, figure] of [[[page], 1, true], [[slow, page], 2, true], [[slow, slow, page], 2, false]]) {
    const once = await china({...request, rows: [rows[3]], releases: {r3: answers}});
    assert.deepEqual([once.asked.filter(url => url.endsWith('/r3.html')).length, / rose 1\.0% /.test(sentences(once)[0]), failures(once).includes('Retail sales release')], [asked, figure, !figure]);
  }
  const short = await china({...request, edit: code => code.replace('hasTime, now, figures, listing })', 'hasTime: () => false, now, figures, listing })')});
  assert.ok(!short.asked.some(url => url.includes('/202612/r')));
  assert.deepEqual([news(short).items.length, sentences(short).every(text => text.endsWith(': released; see the publisher\'s page for the figures.'))], [5, true]);
});

test('China: a release that proves older than the list is not shown, and its page is read once', async () => {
  // The first list starts at 16:31 on the 28th. The bureau's list gives only the day; the page says 09:30.
  const rows = [['2026-12-28', '2026年11月份70个大中城市商品住宅销售价格变动情况']], releases = {t20261228_1: releasePage('2026/12/28 09:30')};
  const first = await china({rows, releases, previous: before(MONDAY), now: TUESDAY});
  // The record says that no brief has listed it, instead of naming a day on which one did.
  const record = {'Home prices in 70 cities|November 2026': null};
  assert.deepEqual([news(first).status, news(first).memory.shown, first.asked.filter(url => url.includes('t20261228')).length], ['quiet', record, 1]);
  const second = await china({rows, releases, previous: follow(first, TUESDAY), now: WEDNESDAY});
  assert.deepEqual([news(second).status, news(second).memory.shown, second.asked.filter(url => url.includes('t20261228')).length], ['quiet', record, 0]);
  // Months later the bureau's list no longer reaches back so far, and the entry goes too.
  const later = await china({previous: {generatedAt: '2027-06-10T08:31:00.000Z', officialReleases: news(second)}, now: '2027-06-11T08:30:00Z'});
  assert.deepEqual(news(later).memory.shown, {});
});

// For the Weekly: what each brief of the last days could not settle.
test('the record keeps what the briefs of the last ten days left open', async () => {
  const given = {gdp: refused, previous: withRecord(DEC23), now: DEC24}, first = await us(given), second = await us({previous: follow(first, DEC24), now: DEC25});
  assert.deepEqual(news(second).memory.days, {[DEC24]: ['BEA (GDP)'], [DEC25]: []});
  // A second brief of the same day stands beside the first, and what is older than ten days goes.
  const again = await us({previous: follow(second, DEC25), now: '2026-12-25T15:00:00.000Z'});
  assert.deepEqual(Object.keys(news(again).memory.days), [DEC24, DEC25, '2026-12-25T15:00:00.000Z']);
  assert.deepEqual(Object.keys(news(await us({previous: follow(again, '2027-01-03T13:01:00.000Z'), now: '2027-01-03T13:02:00.000Z'})).memory.days), [DEC25, '2026-12-25T15:00:00.000Z', '2027-01-03T13:02:00.000Z']);
  // A damaged part of it is dropped, and is no reason to doubt the record of releases.
  for (const days of [7, null, ['x'], {soon: []}, {[DEC25]: 'BEA'}, {[DEC25]: [7]}, {'2027-05-01T00:00:00.000Z': []}]) {
    const previous = follow(first, DEC24);
    previous.officialReleases = {...previous.officialReleases, memory: {...previous.officialReleases.memory, days}};
    const run = await us({previous, now: DEC26});
    assert.deepEqual([news(run).memory.days, news(run).notes], [{[DEC26]: []}, [NOTHING_NEW]], JSON.stringify(days));
  }
  // China's too, and a step that broke left everything open.
  const cn = await china({pages: [refused], previous: withRecord(MONDAY), now: TUESDAY});
  assert.deepEqual(news(cn).memory.days, {[TUESDAY]: ['National Bureau of Statistics']});
  // So is what was left out without a day or a period: the Weekly has to say that it may be missing.
  const unnamed = await us({census: [item({title: 'New Home Sales', at: RELEASED, text: 'Sales were 600,000.'})], previous: withRecord(DEC23), now: DEC24});
  assert.deepEqual([news(unnamed).gaps, news(unnamed).memory.days], [[], {[DEC24]: ['New home sales']}]);
});

test('if the step itself breaks, the brief says so and carries the record on', async () => {
  // With the plans on record and the newest periods shown: December's gold price stood in an earlier brief.
  const shown = {'GDP|3rd Quarter 2026, second estimate': '2026-11-26T13:01:00.000Z'}, plans = {'Unemployment|2026-12': '2027-01-08T13:30:00.000Z'}, newest = {gold: '2026-12'}, record = {shown, plans, newest};
  const edit = code => code.replace('const shown = remembered(record, now)', "throw new Error('broken'); const shown = remembered(record, now)");
  for (const run of [await us({previous: withRecord(DEC23, record), now: DEC24, edit}), await china({previous: withRecord(MONDAY, record), now: TUESDAY, edit})]) {
    assert.deepEqual([news(run).status, news(run).items, news(run).notes], ['failed', [], ['None listed: this step did not finish.']]);
    assert.deepEqual([news(run).memory.shown, news(run).memory.plans, news(run).memory.newest], [shown, plans, newest]);
    assert.equal(failures(run).at(-1), 'Official releases');
    // Every publisher is open then, and so are the three US figures that wait for a release. No figure goes back either.
    const us3 = {gdp: 'unread', cpi: 'unread', unemployment: 'unread', gold: 'older'}, [gaps, pending] = run.data.figures.bond ? [['National Bureau of Statistics'], {gold: 'older'}] : [['BEA', 'BLS', 'Census Bureau', 'Federal Reserve'], us3];
    assert.deepEqual([[...news(run).gaps].sort(), news(run).pending, Object.values(news(run).memory.days)], [gaps, pending, [news(run).gaps]]);
  }
});
