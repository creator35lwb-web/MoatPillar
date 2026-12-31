import test from 'node:test';
import assert from 'node:assert/strict';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {ADDRESSES, listing, publishers, releasePage} from './helpers/publishers.mjs';

// W62: China's monthly CPI, PPI and PMI are read from the statistics bureau's list of releases, which holds 15 a
// page. On 29 December 2026 all three stood on the second page, and the brief printed the 2025 inflation figure in
// place of November's, without PPI, PMI or a word about it.
const LISTING = ADDRESSES.CN.bureau;
const CPI = ['2026-12-09', '2026年11月份居民消费价格同比上涨0.6%', 't20261209_1'];
const PPI = ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨5.3% 环比下降0.3%', 't20261209_2'];
const PMI = ['2026-11-30', '2026年11月中国采购经理指数运行情况', 't20261130_3'];
const other = n => ['2026-12-24', '2026年' + n + '月下旬流通领域重要生产资料市场价格变动情况', 't20261224_' + n];
const survey = (month, factories, others) => releasePage('2026/11/30 09:30', month + ' 月份，制造业采购经理指数（ PMI ）为 ' + factories + '% ，比上月上升 0.1 个百分点。', month + ' 月份，非制造业商务活动指数为 ' + others + '% ，与上月持平。');

// The China fetch with every other source answering, on the given list pages. A page given as an Error is refused.
async function chinaWith(pages, {releases = {}, day = '2026-12-29'} = {}) {
  const now = Date.parse(day + 'T08:30:30Z'), respond = publishers('CN', now, {list: pages.map(page => (page instanceof Error ? page : listing(...page))), pages: {t20261130_3: survey(11, 49.4, 49.7), ...releases}});
  const {data, asked} = await runFetch('CN', respond, now);
  return {data, now, listed: asked.filter(url => url === LISTING || url.startsWith(LISTING + 'index_'))};
}
const monthly = ({figures: {cpi, ppi, pmi}}) => ({cpi, ppi, pmi});
// Each comes with the address of its own release.
const own = id => ({page: LISTING + id.slice(1, 7) + '/' + id + '.html'});
const NOVEMBER = {cpi: {at: '2026-11', value: 0.6, ...own(CPI[2])}, ppi: {at: '2026-11', value: 5.3, ...own(PPI[2])}, pmi: {at: '2026-11', value: 49.4, nonMfg: 49.7, ...own(PMI[2])}};
const health = ({_health}) => [_health.status, _health.missing];
const refused = new Error('HTTP 503');

test('29 December: all three figures are found on the second page', async () => {
  const {data, listed} = await chinaWith([[other(1)], [CPI, PPI, PMI]]);
  assert.deepEqual(monthly(data), NOVEMBER);
  assert.deepEqual(listed, [LISTING, LISTING + 'index_1.html']);
  assert.deepEqual(health(data), ['OK', []]);
});

test('any one of the three alone on the second page is found, as the PMI had to be on 24 December', async () => {
  for (const late of [CPI, PPI, PMI]) {
    const {data, listed} = await chinaWith([[CPI, PPI, PMI].filter(release => release !== late), [late]]);
    assert.deepEqual(monthly(data), NOVEMBER, late[1]);
    assert.equal(listed.length, 2);
  }
});

test('a figure on the third or fourth page is still found', async () => {
  const third = await chinaWith([[other(1)], [CPI, PMI], [PPI]]);
  assert.deepEqual([monthly(third.data), third.listed.length], [NOVEMBER, 3]);
  const fourth = await chinaWith([[PMI], [other(1)], [CPI], [PPI]]);
  assert.deepEqual([monthly(fourth.data), fourth.listed.length], [NOVEMBER, 4]);
});

test('no older page is asked for once all three are found', async () => {
  const {data, listed} = await chinaWith([[PMI, other(1), CPI, PPI]]);
  assert.deepEqual([monthly(data), listed], [NOVEMBER, [LISTING]]);
});

test('the newer page stands: last month\'s release further down never replaces this month\'s', async () => {
  const october = [['2026-11-09', '2026年10月份居民消费价格同比上涨0.7%'], ['2026-11-09', '2026年10月份工业生产者出厂价格同比上涨5.7%', 't20261109_2'], ['2026-10-31', '2026年10月中国采购经理指数运行情况']];
  const {data} = await chinaWith([[CPI], [PMI, ...october], [PPI]]);
  assert.deepEqual(monthly(data), {...NOVEMBER, ppi: {at: '2026-10', value: 5.7, ...own('t20261109_2')}}, 'the newest one listed on the pages read');
});

// What a reader sees of them: the economy's rows, and the notice.
function shown({data, now}) {
  const {message, payload} = writeBrief('CN', data, {now: new Date(now).toISOString()}), rows = payload.sections.find(({id}) => id === 'economy').rows;
  return {message, payload, rows: rows.map(({label, value, note}) => [label, value, note])};
}

// On the last day of a month its PMI is out, and its CPI and PPI follow about ten days later. Made-up December figures.
test('31 December: December\'s PMI stands beside November\'s CPI and PPI, each with its own month', async () => {
  const december = ['2026-12-31', '2026年12月中国采购经理指数运行情况', 't20261231_3'], releases = {t20261231_3: survey(12, 50.2, 50.4)};
  const both = await chinaWith([[december, other(1)], [CPI, PPI, PMI]], {releases, day: '2026-12-31'});
  assert.deepEqual([monthly(both.data), health(both.data)], [{...NOVEMBER, pmi: {at: '2026-12', value: 50.2, nonMfg: 50.4, ...own('t20261231_3')}}, ['OK', []]]);
  const {message, rows} = shown(both);
  assert.ok(message.includes('\nConsumer prices, 12-month change <code>+0.6%</code> <i>(Nov 2026)</i>\nProducer prices, 12-month change <code>+5.3%</code> <i>(Nov 2026)</i>\nManufacturing PMI <code>50.2</code> <i>(Dec 2026)</i>\n<i>The PMI was above 50, '));
  assert.deepEqual(rows, [['Consumer prices, 12-month change', '+0.6%', 'Nov 2026'], ['Producer prices, 12-month change', '+5.3%', 'Nov 2026'], ['Manufacturing PMI', '50.2', 'Dec 2026']]);
  // The page with November's prices is refused: the PMI stays, and the two others are named.
  const half = await chinaWith([[december, other(1)], refused], {releases, day: '2026-12-31'});
  assert.deepEqual([monthly(half.data), health(half.data)], [{cpi: undefined, ppi: undefined, pmi: {at: '2026-12', value: 50.2, nonMfg: 50.4, ...own('t20261231_3')}}, ['DEGRADED', ['consumer prices', 'producer prices']]]);
  assert.ok(half.data._health.failed.some(({source}) => source === 'Statistics bureau, list of releases'));
});

// The bureau's own sentences, from the release pages of December 2025 to April 2026.
const pageOf = (title, sentence) => '<h1>' + title + '</h1><div><span>2026/04/10 09:30</span><p>' + sentence + '</p></div>';
test('a title that tells the change in words: the figure comes from the release\'s own page', async () => {
  const cases = [
    ['2025年12月份工业生产者出厂价格同比降幅收窄 环比涨幅扩大', '2025 年 12 月份，全国工业生产者出厂价格同比下降 1.9% ，降幅比上月收窄 0.3 个百分点；环比上涨 0.2%', -1.9, '2025-12'],
    ['2025年11月份工业生产者出厂价格环比继续上涨', '2025 年 11 月份，全国工业生产者出厂价格同比下降 2.2% ，工业生产者购进价格同比下降 2.5% ；', -2.2, '2025-11'],
    ['2026年3月份工业生产者出厂价格同比由降转涨 环比涨幅扩大', '2026 年 3 月份，全国工业生产者出厂价格同比由上月下降 0.9% 转为上涨 0.5% ；环比上涨 1.0%', 0.5, '2026-03'],
    ['2026年3月份工业生产者出厂价格同比由涨转平', '2026 年 3 月份，全国工业生产者出厂价格同比由上月上涨 0.1% 转为持平；环比上涨 1.0%', 0, '2026-03'],
  ];
  for (const [title, sentence, value, at] of cases) {
    // An older release with a figure in its title, on the same page and on the next, does not stand in.
    const {data, listed} = await chinaWith([[CPI, PMI, ['2026-04-10', title, 't20260410_1'], PPI], [PPI]], {releases: {t20260410_1: pageOf(title, sentence)}});
    assert.deepEqual([data.figures.ppi, listed.length, health(data)], [{at, value, ...own('t20260410_1')}, 1, ['OK', []]], title);
  }
});

// L's W90: a right title proves nothing about the words below it.
test('a figure on a release\'s own page counts only for the month in its title', async () => {
  const told = ['2026-12-09', '2026年11月份工业生产者出厂价格同比涨幅回落', 't20261209_9'];
  const page = (first, second = first) => '<h1>' + PMI[1] + '</h1><p>' + first + '，制造业采购经理指数（ PMI ）为 49.4% ，比上月上升 0.1 个百分点。</p><p>' + second + '，非制造业商务活动指数为 49.7% 。</p>';
  const prices = month => pageOf(told[1], month + '，全国工业生产者出厂价格同比上涨 5.3% ，');
  const read = async (survey, change) => { const {data} = await chinaWith([[CPI, told, PMI]], {releases: {[PMI[2]]: survey, [told[2]]: change}}), {ppi, pmi} = data.figures; return [pmi?.at, pmi?.value, pmi?.nonMfg, ppi?.at, ppi?.value, data._health.missing]; };
  const whole = ['2026-11', 49.4, 49.7, '2026-11', 5.3, []], right = [page('11 月份'), prices('2026 年 11 月份')];
  assert.deepEqual(await read(...right), whole);
  assert.deepEqual(await read(page('2026 年 11 月份'), prices('11 月份')), whole, 'with its year and without');
  assert.deepEqual(await read(page('11 月份，受假期影响'), prices('11 月份')), whole, 'with other words in between');
  // Under the right title the words of another month, or of a year before. Without a title, words without a month.
  for (const [month, titled] of [['10 月份', true], ['1 月份', true], ['2025 年 11 月份', true], ['', false]]) {
    const under = (html, [, title]) => (titled ? html : html.replace(title, ''));
    assert.deepEqual(await read(under(page(month), PMI), right[1]), [undefined, undefined, undefined, '2026-11', 5.3, ['manufacturing PMI']], month);
    assert.deepEqual(await read(right[0], under(prices(month), told)), ['2026-11', 49.4, 49.7, undefined, undefined, ['producer prices']], month);
  }
  // The second index alone may be another month's.
  assert.deepEqual(await read(page('11 月份', '10 月份'), right[1]), ['2026-11', 49.4, undefined, '2026-11', 5.3, []]);
});

test('a release whose figure cannot be read is named as missing, and no older month takes its place', async () => {
  const title = '2026年12月份工业生产者出厂价格同比涨幅回落';
  for (const body of ['<p>页面维护中</p>', pageOf(title, '全国工业生产者出厂价格同比上涨 53% ，'), new Error('HTTP 404')]) {
    const {data} = await chinaWith([[['2027-01-09', title, 't20270109_1'], CPI, PMI], [PPI]], {releases: {t20270109_1: body}, day: '2027-01-09'});
    assert.deepEqual([data.figures.ppi, health(data)], [undefined, ['DEGRADED', ['producer prices']]]);
  }
  for (const body of ['<p>页面维护中</p>', survey(11, 4.94, 49.7), new Error('HTTP 404')]) {
    assert.deepEqual(health((await chinaWith([[CPI, PPI, PMI]], {releases: {t20261130_3: body}})).data), ['DEGRADED', ['manufacturing PMI']]);
  }
  // The second index alone may be missing: only the releases' sentence shows it.
  assert.deepEqual((await chinaWith([[CPI, PPI, PMI]], {releases: {t20261130_3: survey(11, 49.4, 4.97)}})).data.figures.pmi, {at: '2026-11', value: 49.4, ...own(PMI[2])});
});

// The figures and the list of releases have one clock (W89): what is dated after today is out for neither.
test('a release that is dated after today gives no figure yet, and the month before it stands', async () => {
  const tomorrow = ['2027-01-09', '2026年12月份居民消费价格同比上涨0.9%', 't20270109_1'];
  for (const [day, at] of [['2027-01-08', '2026-11'], ['2027-01-09', '2026-12']]) {
    const {data} = await chinaWith([[tomorrow, CPI, PPI, PMI]], {day});
    assert.equal(data.figures.cpi.at, at);
    assert.equal(data.officialReleases.items.some(({period}) => period === 'December 2026'), at === '2026-12', 'the list says the same');
  }
  // One that the bureau lists without a day is out: its title names the month.
  const undated = await chinaWith([[['', ...CPI.slice(1)], PPI, PMI]]);
  const {cpi, ppi, pmi} = monthly(undated.data);
  assert.deepEqual([cpi.at, cpi.value, {ppi, pmi}, undated.listed.length], ['2026-11', 0.6, {ppi: NOVEMBER.ppi, pmi: NOVEMBER.pmi}, 1]);
});

test('a release\'s page is opened on the bureau\'s own website only', async () => {
  const away = listing(CPI, PPI, PMI).replaceAll('./202611/', 'https://example.org/'), now = Date.parse('2026-12-29T08:30:30Z');
  const {data, asked} = await runFetch('CN', publishers('CN', now, {list: [away]}), now);
  assert.deepEqual([health(data), asked.some(url => url.includes('example.org'))], [['DEGRADED', ['manufacturing PMI']], false]);
});

test('a title that gives the figure is read as it stands: up, down or flat', async () => {
  for (const [words, value] of [['上涨0.6%', 0.6], ['下降0.3% 环比上涨0.1%', -0.3], ['持平', 0], ['持平 环比下降0.2%', 0]]) {
    const {data} = await chinaWith([[['2026-12-09', '2026年11月份居民消费价格同比' + words, 't20261209_1'], PPI, PMI]]);
    assert.deepEqual(data.figures.cpi, {at: '2026-11', value, ...own(CPI[2])}, words);
  }
});

test('an older page that is refused costs only what stood on it', async () => {
  const {data, listed} = await chinaWith([[CPI], refused]);
  assert.deepEqual([monthly(data), listed.length, health(data)], [{...NOVEMBER, ppi: undefined, pmi: undefined}, 2, ['DEGRADED', ['producer prices', 'manufacturing PMI']]]);
});

test('when no monthly figure can be read, the brief names all three, and no yearly one takes their place', async () => {
  for (const pages of [[refused], []]) {
    const run = await chinaWith(pages);
    assert.equal(run.listed.length, pages.length ? 1 : 4, 'at most four pages');
    assert.deepEqual([monthly(run.data), health(run.data)], [{cpi: undefined, ppi: undefined, pmi: undefined}, ['DEGRADED', ['consumer prices', 'producer prices', 'manufacturing PMI']]]);
    const {message, payload} = writeBrief('CN', run.data, {now: new Date(run.now).toISOString()});
    assert.match(message, /\n\n⚠️ <b>PARTIAL DATA<\/b> - not available for this brief: consumer prices, producer prices, manufacturing PMI\.\n\n/);
    assert.deepEqual(payload.health, {status: 'DEGRADED', missing: ['consumer prices', 'producer prices', 'manufacturing PMI']}, 'the dashboard keeps the same record');
    // The World Bank's figures of a year stand in a section of their own, and what is explained is only what is shown.
    assert.ok(!payload.sections.some(({id}) => id === 'economy') && !message.includes('ECONOMY') && !message.includes('PMI was'));
    assert.deepEqual(payload.sections.find(({id}) => id === 'background').rows.map(({label, note}) => [label, note]), [['Real GDP, yearly change', '2025 on 2024'], ['Unemployment rate, modeled ILO estimate', '2025']]);
  }
});

test('the bureau is credited by name and website, in the post and on the dashboard', async () => {
  const {message, payload} = shown(await chinaWith([[PMI, CPI, PPI]]));
  assert.match(message, /📎 <i>.*>consumer prices<.*: National Bureau of Statistics of China \(www\.stats\.gov\.cn\)/i);
  assert.ok(payload.credits.some(({name, url}) => name === 'National Bureau of Statistics of China (www.stats.gov.cn)' && url === 'https://www.stats.gov.cn/'));
});
