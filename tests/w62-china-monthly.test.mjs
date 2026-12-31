import test from 'node:test';
import assert from 'node:assert/strict';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {epochAt, ecbRates, csiPerf, yahooChart, closeTime, EXCHANGE_OF, sessionsTo} from './helpers/sessions.mjs';
import {groundTruth, pipeline, runNode, validAnalysis} from './helpers/n8n.mjs';

// W62: China's monthly CPI, PPI and PMI are read from the statistics bureau's list of releases, which holds 15 a
// page. On 29 December 2026 all three stood on the second page, and the brief printed the 2025 inflation figure in
// place of November's, without PPI, PMI or a word about it.
const LISTING = 'https://www.stats.gov.cn/sj/zxfb/';
const CPI = {title: '2026年11月份居民消费价格同比上涨0.6%', id: 't20261209_1966050'};
const PPI = {title: '2026年11月份工业生产者出厂价格同比上涨5.3% 环比下降0.3%', id: 't20261209_1966049'};
const PMI = {title: '2026年11月中国采购经理指数运行情况', id: 't20261130_1965955'};
const other = n => ({title: '2026年' + n + '月下旬流通领域重要生产资料市场价格变动情况', id: 't20261224_19700' + n});

// One page of the list as the bureau writes it: each release twice, once for wide screens and once for narrow ones.
const page = (...releases) => '<ul>' + releases.map(({title, id}) => '<li>' + ['fl pc_1600', 'fl mhide pc1200']
  .map(cls => `\n\t<a class="${cls}" href="./${id.slice(1, 7)}/${id}.html" target="_blank" title='${title}'>\n\t\t${title}\n\t</a>`).join('') + '\n<span>\n2026-12-09\n</span></li>').join('') + '</ul>';
// The bureau's own sentences of 30 November 2026.
const RELEASES = {[PMI.id]: '<p>11 月份，制造业采购经理指数（ PMI ）为 49.4% ，比上月上升 0.1 个百分点，制造业景气水平略有回升。</p><p>11 月份，非制造业商务活动指数为 49.7% ，与上月持平。</p>'};

// ChinaBond's table: the curve's name, the date, then the yields from three months to thirty years.
const curve = date => '<table><tr>' + ['中债国债收益率曲线', date, 1.1, 1.15, 1.2, 1.3, 1.4, 1.5, 1.55, 2.0].map(cell => `<td>${cell}</td>`).join('') + '</tr></table>';

// The China fetch with every other source answering, on the given list pages. A page given as an Error is refused.
async function chinaWith(pages, {prices = true, releases = {}, day = '2026-12-29', bond = true, valuation = true} = {}) {
  const [older, before] = sessionsTo('CN', day, 3);
  const {data, requested} = await runFetchingNode('Fetch All China Market Data', ({url}) => {
    if (url.startsWith(LISTING + '20')) return {...RELEASES, ...releases}[/(t\d+_\d+)\.html$/.exec(url)[1]];
    if (url.startsWith(LISTING)) {
      const answer = pages[url === LISTING ? 0 : Number(/index_(\d+)\.html$/.exec(url)[1])];
      if (answer instanceof Error) throw answer;
      return answer ?? page(other(1), other(2));
    }
    if (url.includes('worldbank.org')) return [{}, [{value: 0.0634, date: '2025'}]];
    if (url.includes('chinabond.com.cn')) return bond ? curve(before) : '<html></html>';
    if (!prices) throw new Error('HTTP 503');
    if (url.includes('csindex.com.cn') && !valuation) return {data: csiPerf([[before, 100], [day, 105]]).data.map(row => ({...row, peg: null}))};
    if (url.includes('csindex.com.cn')) return csiPerf([[before, 100], [day, 105]]);
    if (url.includes('ecb.europa.eu')) return ecbRates([[older, 1.0695, 7.1433], [before, 1.0677, 7.1355]]);
    const symbol = url.includes('/chart/') && decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    if (!EXCHANGE_OF[symbol]) throw new Error('not part of this test');
    return yahooChart({exchange: EXCHANGE_OF[symbol], bars: sessionsTo(EXCHANGE_OF[symbol], day, 2).map((date, i) => [date, [100, 105][i]]),
      price: 105, marketTime: closeTime(EXCHANGE_OF[symbol], day)});
  }, undefined, epochAt('CN', day, '16:30') * 1000);
  return {data, listed: requested.map(({url}) => url).filter(url => url.startsWith(LISTING) && !url.startsWith(LISTING + '20'))};
}
const monthly = data => [data.cpiValue, data.cpiYear, data.ppiValue, data.ppiMonth, data.pmiValue, data.pmiNonMfg, data.pmiMonth];
const NOVEMBER = ['+0.6%', 'Nov 2026', '+5.3%', 'Nov 2026', '49.4', '49.7', 'Nov 2026'];
const health = ({_health}) => [_health.status, _health.missing];

test('29 December: all three figures are found on the second page', async () => {
  const {data, listed} = await chinaWith([page(other(1)), page(CPI, PPI, PMI)]);
  assert.deepEqual(monthly(data), NOVEMBER);
  assert.deepEqual(listed, [LISTING, LISTING + 'index_1.html']);
  assert.deepEqual(health(data), ['OK', []]);
});

test('any one of the three alone on the second page is found, as the PMI had to be on 24 December', async () => {
  for (const late of [CPI, PPI, PMI]) {
    const {data, listed} = await chinaWith([page(...[CPI, PPI, PMI].filter(release => release !== late)), page(late)]);
    assert.deepEqual(monthly(data), NOVEMBER, late.title);
    assert.equal(listed.length, 2);
  }
});

test('a figure on the third or fourth page is still found', async () => {
  const third = await chinaWith([page(other(1)), page(CPI, PMI), page(PPI)]);
  assert.deepEqual(monthly(third.data), NOVEMBER);
  assert.equal(third.listed.length, 3);
  const fourth = await chinaWith([page(PMI), page(other(1)), page(CPI), page(PPI)]);
  assert.deepEqual(monthly(fourth.data), NOVEMBER);
  assert.equal(fourth.listed.length, 4);
});

test('no older page is asked for once all three are found', async () => {
  const {data, listed} = await chinaWith([page(PMI, other(1), CPI, PPI)]);
  assert.deepEqual(monthly(data), NOVEMBER);
  assert.deepEqual(listed, [LISTING]);
});

test('the newer page stands: last month\'s release further down never replaces this month\'s', async () => {
  const october = [{title: '2026年10月份居民消费价格同比上涨0.7%', id: 't20261109_1'}, {title: '2026年10月份工业生产者出厂价格同比上涨5.7%', id: 't20261109_2'},
    {title: '2026年10月中国采购经理指数运行情况', id: 't20261031_3'}];
  const {data} = await chinaWith([page(CPI), page(PMI, ...october), page(PPI)]);
  assert.deepEqual([data.cpiValue, data.cpiYear, data.pmiMonth], ['+0.6%', 'Nov 2026', 'Nov 2026']);
  assert.deepEqual([data.ppiValue, data.ppiMonth], ['+5.7%', 'Oct 2026'], 'the newest one listed on the pages read');
});

// On the last day of a month its PMI is out, and its CPI and PPI follow about ten days later. Made-up December figures.
test('31 December: December\'s PMI stands beside November\'s CPI and PPI, each with its own month', async () => {
  const december = {title: '2026年12月中国采购经理指数运行情况', id: 't20261231_1966300'};
  const releases = {[december.id]: '<p>12 月份，制造业采购经理指数（ PMI ）为 50.2% 。</p><p>12 月份，非制造业商务活动指数为 50.4% 。</p>'};
  const both = await chinaWith([page(december, other(1)), page(CPI, PPI, PMI)], {releases, day: '2026-12-31'});
  assert.deepEqual(monthly(both.data), ['+0.6%', 'Nov 2026', '+5.3%', 'Nov 2026', '50.2', '50.4', 'Dec 2026']);
  assert.deepEqual(health(both.data), ['OK', []]);
  const shown = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), ...both.data}});
  assert.match(shown.message, /CPI <code>\+0\.6%<\/code> \(Nov 2026\)[^\n]* · PPI <code>\+5\.3%<\/code> \(Nov 2026\) · PMI <code>50\.2<\/code> \(Dec 2026\)/);
  assert.deepEqual(shown.payload.economic.filter(row => ['cpiValue', 'ppiValue', 'pmiValue'].includes(row.factKey)).map(row => row.period), ['Nov 2026', 'Nov 2026', 'Dec 2026']);
  // The page with November's prices is refused: the PMI stays, and the annual inflation figure is named as a stand-in.
  const half = await chinaWith([page(december, other(1)), new Error('HTTP 503')], {releases, day: '2026-12-31'});
  assert.deepEqual(monthly(half.data), ['0.06%', '2025', 'N/A', 'N/A', '50.2', '50.4', 'Dec 2026']);
  assert.deepEqual(health(half.data), ['DEGRADED', ['monthly CPI', 'PPI']]);
});

// The bureau's own sentences, from the release pages of December 2025 to April 2026.
const releasePage = (title, sentence) => '<h1>' + title + '</h1><div><span>2026/04/10 09:30</span><p>' + sentence + '</p></div>';
test('a title that tells the change in words: the figure comes from the release\'s own page', async () => {
  const cases = [
    ['2025年12月份工业生产者出厂价格同比降幅收窄 环比涨幅扩大', '2025 年 12 月份，全国工业生产者出厂价格同比下降 1.9% ，降幅比上月收窄 0.3 个百分点；环比上涨 0.2%', '-1.9%', 'Dec 2025'],
    ['2025年11月份工业生产者出厂价格环比继续上涨', '2025 年 11 月份，全国工业生产者出厂价格同比下降 2.2% ，工业生产者购进价格同比下降 2.5% ；', '-2.2%', 'Nov 2025'],
    ['2026年3月份工业生产者出厂价格同比由降转涨 环比涨幅扩大', '2026 年 3 月份，全国工业生产者出厂价格同比由上月下降 0.9% 转为上涨 0.5% ；环比上涨 1.0%', '+0.5%', 'Mar 2026'],
    ['2026年3月份工业生产者出厂价格同比由涨转平', '2026 年 3 月份，全国工业生产者出厂价格同比由上月上涨 0.1% 转为持平；环比上涨 1.0%', '+0.0%', 'Mar 2026'],
  ];
  for (const [title, sentence, value, month] of cases) {
    const ppi = {title, id: 't20260410_1'};
    // An older release with a figure in its title, on the same page and on the next, does not stand in.
    const {data, listed} = await chinaWith([page(CPI, PMI, ppi, PPI), page(PPI)], {releases: {[ppi.id]: releasePage(title, sentence)}});
    assert.deepEqual([data.ppiValue, data.ppiMonth], [value, month], title);
    assert.equal(listed.length, 1);
    assert.deepEqual(health(data), ['OK', []]);
  }
});

// L's W90: a right title proves nothing about the words below it.
test('a figure on a release\'s own page counts only for the month in its title', async () => {
  const survey = (first, second = first) => '<h1>' + PMI.title + '</h1><p>' + first + '，制造业采购经理指数（ PMI ）为 49.4% ，比上月上升 0.1 个百分点。</p><p>' + second + '，非制造业商务活动指数为 49.7% 。</p>';
  const ppi = {title: '2026年11月份工业生产者出厂价格同比涨幅回落', id: 't20261209_9'}, prices = month => releasePage(ppi.title, month + '，全国工业生产者出厂价格同比上涨 5.3% ，');
  const read = async releases => { const {data} = await chinaWith([page(CPI, ppi, PMI)], {releases}); return [data.pmiValue, data.pmiNonMfg, data.pmiMonth, data.ppiValue, data.ppiMonth, data._health.missing]; };
  const whole = ['49.4', '49.7', 'Nov 2026', '+5.3%', 'Nov 2026', []], right = {[PMI.id]: survey('11 月份'), [ppi.id]: prices('2026 年 11 月份')};
  assert.deepEqual(await read(right), whole);
  assert.deepEqual(await read({[PMI.id]: survey('2026 年 11 月份'), [ppi.id]: prices('11 月份')}), whole, 'with its year and without');
  assert.deepEqual(await read({[PMI.id]: survey('11 月份，受假期影响'), [ppi.id]: prices('11 月份')}), whole, 'with other words in between');
  // Under the right title the words of another month, or of a year before. Without a title, words without a month.
  for (const [month, titled] of [['10 月份', true], ['1 月份', true], ['2025 年 11 月份', true], ['', false]]) {
    const under = (html, {title}) => (titled ? html : html.replace(title, ''));
    assert.deepEqual(await read({...right, [PMI.id]: under(survey(month), PMI)}), ['N/A', 'N/A', 'N/A', '+5.3%', 'Nov 2026', ['PMI']], month);
    assert.deepEqual(await read({...right, [ppi.id]: under(prices(month), ppi)}), ['49.4', '49.7', 'Nov 2026', 'N/A', 'N/A', ['PPI']], month);
  }
  // The second index alone may be another month's.
  assert.deepEqual(await read({...right, [PMI.id]: survey('11 月份', '10 月份')}), ['49.4', 'N/A', 'Nov 2026', '+5.3%', 'Nov 2026', []]);
});

test('a release whose figure cannot be read is named as missing, and no older month takes its place', async () => {
  const ppi = {title: '2026年12月份工业生产者出厂价格同比涨幅回落', id: 't20270109_1'};
  for (const body of ['<p>页面维护中</p>', releasePage(ppi.title, '全国工业生产者出厂价格同比上涨 53% ，')]) {
    const {data} = await chinaWith([page(ppi, CPI, PMI), page(PPI)], {releases: {[ppi.id]: body}});
    assert.equal(data.ppiValue, 'N/A');
    assert.deepEqual(health(data), ['DEGRADED', ['PPI']]);
    assert.ok(data._health.failed.some(({source}) => source === 'NBS PPI'));
  }
});

test('a title that gives the figure is read as it stands: up, down or flat', async () => {
  for (const [words, value] of [['上涨0.6%', '+0.6%'], ['下降0.3% 环比上涨0.1%', '-0.3%'], ['持平', '+0.0%'], ['持平 环比下降0.2%', '+0.0%']]) {
    const {data} = await chinaWith([page({title: '2026年11月份居民消费价格同比' + words, id: CPI.id}, PPI, PMI)]);
    assert.equal(data.cpiValue, value, words);
  }
});

test('an older page that is refused costs only what stood on it', async () => {
  const {data, listed} = await chinaWith([page(CPI), new Error('HTTP 503')]);
  assert.deepEqual([data.cpiValue, data.cpiYear, data.ppiValue, data.pmiValue], ['+0.6%', 'Nov 2026', 'N/A', 'N/A']);
  assert.equal(listed.length, 2);
  assert.deepEqual(health(data), ['DEGRADED', ['PPI', 'PMI']]);
  assert.ok(data._health.failed.some(({source}) => source === 'NBS releases'));
});

test('when no monthly figure can be read, the brief says so and shows the annual one with its year', async () => {
  for (const pages of [[new Error('HTTP 503')], []]) {
    const {data, listed} = await chinaWith(pages);
    assert.equal(listed.length, pages.length ? 1 : 4, 'at most four pages');
    assert.deepEqual([data.cpiValue, data.cpiYear, data.ppiValue, data.pmiValue], ['0.06%', '2025', 'N/A', 'N/A']);
    assert.deepEqual(health(data), ['DEGRADED', ['monthly CPI', 'PPI', 'PMI']]);
    const {message, payload} = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), cpiValue: data.cpiValue, cpiYear: data.cpiYear, cpiSource: data.cpiSource, _health: data._health}});
    assert.match(message, /⚠️ <b>PARTIAL DATA<\/b> - some sources unavailable: monthly CPI, PPI, PMI\./);
    assert.match(message, /CPI <code>0\.06%<\/code> \(2025\)/);
    assert.deepEqual([payload.health.status, payload.health.missing], ['DEGRADED', ['monthly CPI', 'PPI', 'PMI']], 'the dashboard keeps the same record');
  }
});

// The two inputs of the China long-term reading. Without the P/E the reading confirmed before is held; without the
// bond yield its comparison with stocks and the rates line are gone. Neither was named until W62.
test('a missing P/E or bond yield is named, in the post and on the page', async () => {
  const state = {};
  const shownWith = async options => {
    const {data} = await chinaWith([page(PMI, CPI, PPI)], options);
    const combined = runNode('combine-all-data1', [{json: {...data, gold: '$2000', goldChange: '+0.30%'}}], {state})[0].json;
    return {data, ...pipeline('CN', validAnalysis('CN'), {data: combined})};
  };
  const all = await shownWith({});
  assert.deepEqual(health(all.data), ['OK', []]);
  assert.match(all.message, /Valuation · FAIR[\s\S]*CSI 300 P\/E <code>13\.00<\/code>[\s\S]*Stocks vs bonds/);
  for (const [options, label] of [[{valuation: false}, 'CSI 300 P/E'], [{bond: false}, '10Y government bond']]) {
    const {data, message, payload} = await shownWith(options);
    assert.deepEqual(health(data), ['DEGRADED', [label]]);
    assert.ok(message.includes('⚠️ <b>PARTIAL DATA</b> - some sources unavailable: ' + label + '.'), label);
    assert.deepEqual(payload.health.missing, [label]);
    assert.match(message, /Valuation · FAIR/, 'the confirmed reading stays');
    assert.doesNotMatch(message, /Stocks vs bonds ·/);
    assert.equal(/Held since [A-Z][a-z]+ \d+ while today's inputs are checked/.test(message), label === 'CSI 300 P/E');
  }
});

test('missing monthly figures never decide an outage', async () => {
  // Five of the eight critical readings are prices: without them it is an outage, with or without the bureau.
  for (const pages of [[page(PMI, CPI, PPI)], [new Error('HTTP 503')]]) assert.equal((await chinaWith(pages, {prices: false})).data._health.status, 'OUTAGE');
  assert.equal((await chinaWith([new Error('HTTP 503')])).data._health.status, 'DEGRADED');
});

test('the bureau is credited by name and website, in the post and on the dashboard', () => {
  const {message, payload} = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), pmiValue: '49.4', pmiMonth: 'Nov 2026'}});
  assert.match(message, /📎 <i>[^<]*NBS \(www\.stats\.gov\.cn\)/);
  assert.ok(payload.sources.includes('National Bureau of Statistics of China (www.stats.gov.cn)'));
});
