import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {writeBrief} from './helpers/n8n.mjs';

// What a brief of official figures says (W80), in the post and in the page's file. The figures here are made up; the
// readers that take them from the publishers have tests of their own (official-figures, official-releases).
const NOW = {US: '2026-12-30T13:00:30.000Z', CN: '2026-12-30T08:30:30.000Z'};
const GOLD = {at: '2026-11', value: 3500, beforeAt: '2026-10', before: 3600};
const FIGURES = {
  US: {
    yields: {at: '2026-12-29', y2: 4.54, y10: 4.94}, fedRange: {at: '2026-12-10', low: 4, high: 4.25}, stress: {at: '2026-12-25', value: -1.4},
    dollar: {at: '2026-12-25', value: 120.16, beforeAt: '2026-12-24', before: 120.4}, gold: GOLD, oil: {at: '2026-11', value: 80.5, beforeAt: '2026-10', before: 82.25},
    gdp: {at: '2026-Q3', value: 3.1, estimate: 'third', page: 'https://www.bea.gov/news/2026/gdp-third-estimate-3rd-quarter-2026'}, cpi: {at: '2026-11', value: 3.2}, unemployment: {at: '2026-11', value: 4.4},
  },
  CN: {
    bond: {at: '2026-12-29', value: 1.62}, yuan: {at: '2026-12-29', value: 6.822430, beforeAt: '2026-12-28', before: 6.728972}, gold: GOLD,
    cpi: {at: '2026-11', value: 0.4, page: 'https://www.stats.gov.cn/sj/zxfb/202612/t20261209_1.html'}, ppi: {at: '2026-11', value: 4.1, page: 'https://www.stats.gov.cn/sj/zxfb/202612/t20261209_2.html'},
    pmi: {at: '2026-11', value: 49.8, page: 'https://www.stats.gov.cn/sj/zxfb/202611/t20261130_3.html'}, gdp: {at: '2025', value: 4.9321}, unemployment: {at: '2025', value: 4.713},
  },
};
// The names of the figures when they are missing, in the order of the brief.
const NAMES = {
  US: ['Treasury yields', 'Fed target range', 'financial stress', 'dollar index', 'gold', 'oil', 'GDP', 'consumer prices', 'unemployment'],
  CN: ['government bond yield', 'yuan', 'gold', 'consumer prices', 'producer prices', 'manufacturing PMI', 'GDP', 'unemployment'],
};
const nameOf = (edition, key) => NAMES[edition][Object.keys(FIGURES[edition]).indexOf(key)];
const RELEASE = {name: 'Durable goods orders', period: 'November 2026', publisher: 'Census Bureau', from: 'Census Bureau, Dec 23', published: '2026-12-23T13:30:00.000Z',
  text: 'New orders for manufactured durable goods in November 2026 rose 0.7 percent.', url: 'https://www.census.gov/durable'};
const MEMORY = {since: '2026-12-01T13:00:00.000Z', shown: {}, months: {}, days: {}};
const LIST = {
  US: {status: 'delivered', checked: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS'], gaps: [], pending: {}, notes: ['Census Bureau links open the newest release.'], items: [RELEASE], memory: MEMORY},
  CN: {status: 'quiet', checked: ['National Bureau of Statistics'], gaps: [], pending: {}, notes: ['None. Checked: National Bureau of Statistics.'], items: [], memory: MEMORY},
};
const QUIET = {US: {...LIST.US, status: 'quiet', notes: ['None. Checked: Federal Reserve, BEA, Census Bureau, BLS.'], items: []}, CN: LIST.CN};
const HEALTHY = {status: 'OK', missing: []};
const call = (date, result, scoredDate, sentiment = 'Bearish') => ({date, sentiment, phase: 'beta', priorDate: date, scoredDate, result, actualChange: '-7.77%'});
const recordOf = (...calls) => ({mpLedger: {US: calls, CN: calls}, mpTrackRecord: {US: calls.filter(({result}) => result), CN: calls.filter(({result}) => result)}});
const CALLS = [call('2026-12-21', 'hit', '2026-12-22'), call('2026-12-22', 'miss', '2026-12-23'), call('2026-12-23', 'hit', '2026-12-24'), call('2026-12-24', 'flat', '2026-12-28'), call('2026-12-28')];

const without = (edition, change) => Object.fromEntries(Object.entries({...FIGURES[edition], ...change}).filter(([, figure]) => figure));
const brief = (edition, {change = {}, now = NOW[edition], health = HEALTHY, state = recordOf(...CALLS), ...run} = {}) =>
  writeBrief(edition, {figures: without(edition, change), officialReleases: LIST[edition], _health: health, ...run}, {state, now});
const contractErrors = (edition, payload, now = NOW[edition]) => validateBrief(payload, {edition, now: Date.parse(now)}).errors;
const sectionOf = ({payload}, id) => payload.sections.find(section => section.id === id);
const plain = html => html.replaceAll(/<[^>]+>/g, '').replaceAll('&amp;', '&');
const PARTIAL = (...names) => '⚠️ <b>PARTIAL DATA</b> - not available for this brief: ' + names.join(', ') + '.\n\n';

test('the US post, word for word', () => {
  assert.equal(brief('US').message, `🏛️ <b>MoatPillar</b> · US Daily Brief · <i>Beta</i>
<i>Wednesday, December 30, 2026</i>

🏦 <b>RATES</b>
10-year Treasury <code>4.94%</code> <i>(Dec 29)</i>
2-year Treasury <code>4.54%</code> <i>(Dec 29)</i>
10-year less 2-year <code>+0.40 percentage points</code> <i>(Dec 29)</i>
Fed target range <code>4.00–4.25%</code> <i>(since Dec 10)</i>

🌡️ <b>GLOBAL FINANCIAL STRESS</b> · <i>Dec 25</i>
<code>-1.40</code> Below the index's historical average, which is zero. One reading does not show a change since the day before, and the index runs two business days behind.

💹 <b>MARKETS</b>
US dollar, Fed broad index <code>120.16</code> ▼ -0.20% <i>(Dec 24 to Dec 25)</i>
Gold, November average <code>$3,500 per troy ounce</code> <i>(October average $3,600)</i>
Oil WTI, November average <code>$80.50 per barrel</code> <i>(October average $82.25)</i>

🏛️ <b>ECONOMY</b>
Real GDP, annualized rate <code>+3.1%</code> <i>(Q2 to Q3 2026, third estimate)</i>
Consumer prices, 12-month change <code>+3.2%</code> <i>(Nov 2026)</i>
Unemployment rate <code>4.4%</code> <i>(Nov 2026)</i>

📢 <b>SELECTED OFFICIAL RELEASES</b> · <i>found since our last check</i>
• New orders for manufactured durable goods in November 2026 rose 0.7 percent. <a href="https://www.census.gov/durable">Census Bureau, Dec 23</a>
<i>Census Bureau links open the newest release.</i>

🔎 <b>LOOK IT UP</b>
US shares, at FRED: <a href="https://fred.stlouisfed.org/series/SP500">S&amp;P 500</a> · <a href="https://fred.stlouisfed.org/series/DJIA">Dow</a>
<i>If a share price moved, which filing would you check for a change in the company's earning power? What else could explain the move?</i>

ℹ️ <b>ABOUT THIS BRIEF</b>
📎 <i><a href="https://www.federalreserve.gov/monetarypolicy/openmarket.htm">Fed target range</a>, <a href="https://www.federalreserve.gov/releases/h10/current/">dollar index (newest release)</a>: Federal Reserve · <a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&amp;field_tdr_date_value_month=202612">Treasury yields</a>: US Treasury · <a href="https://www.financialresearch.gov/financial-stress-index/">Financial stress</a>: Office of Financial Research, accessed Dec 30, 2026 · <a href="https://www.bea.gov/news/2026/gdp-third-estimate-3rd-quarter-2026">GDP</a>: US Bureau of Economic Analysis · Releases: US Census Bureau · <a href="https://www.worldbank.org/en/research/commodity-markets">Gold (Pink Sheet, Nov 2026)</a>, <a href="https://www.worldbank.org/en/research/commodity-markets">oil (Pink Sheet, Nov 2026)</a>: World Bank, CC BY 4.0 · <a href="https://www.bls.gov/news.release/cpi.nr0.htm">Consumer prices (newest release)</a>, <a href="https://www.bls.gov/news.release/empsit.nr0.htm">unemployment (newest release)</a>: US Bureau of Labor Statistics, accessed Dec 30, 2026</i>
<i>BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.</i>
🔗 <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a> · <a href="https://github.com/creator35lwb-web/MoatPillar">Open source</a>
<i>Information only, not financial advice.</i>`);
});

test('the China post, word for word', () => {
  assert.equal(brief('CN').message, `🏛️ <b>MoatPillar</b> · China Daily Brief · <i>Beta</i>
<i>Wednesday, December 30, 2026</i>

🏦 <b>RATES</b>
10-year government bond yield <code>1.62%</code> <i>(Dec 29)</i>

💹 <b>MARKETS</b>
Yuan per US dollar <code>6.822</code> ▲ +1.4%
<i>Yuan weaker against the dollar · Dec 28 to Dec 29 · a cross-rate that we calculate from the European Central Bank's euro rates</i>
Gold, November average <code>$3,500 per troy ounce</code> <i>(October average $3,600)</i>

🏛️ <b>ECONOMY</b>
Consumer prices, 12-month change <code>+0.4%</code> <i>(Nov 2026)</i>
Producer prices, 12-month change <code>+4.1%</code> <i>(Nov 2026)</i>
Manufacturing PMI <code>49.8</code> <i>(Nov 2026)</i>
<i>The PMI was below 50, the survey's line between expansion and contraction on the month before. It does not measure how much output grew.</i>

📚 <b>ANNUAL BACKGROUND</b>
Real GDP, yearly change <code>+4.93%</code> <i>(2025 on 2024)</i>
Unemployment rate, modeled ILO estimate <code>4.71%</code> <i>(2025)</i>

📢 <b>SELECTED OFFICIAL RELEASES</b> · <i>found since our last check</i>
<i>None. Checked: National Bureau of Statistics.</i>

🔎 <b>LOOK IT UP</b>
China's shares: Shanghai (<a href="https://www.sse.com.cn/">上海证券交易所</a>) · Shenzhen (<a href="https://www.szse.cn/">深圳证券交易所</a>)
Price against earnings of the CSI 300: China Securities Index (<a href="https://www.csindex.com.cn/">中证指数有限公司</a>)
<i>China's 10-year government bond yield was 1.62% on Dec 29. A company's cash flows are less certain. What would you want to know about its customers, debt and equipment costs before comparing it with a bond?</i>

ℹ️ <b>ABOUT THIS BRIEF</b>
📎 <i><a href="https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=cn_ZH&amp;nameType=1">Government bond yield</a>: 中华人民共和国财政部 (Ministry of Finance) · <a href="https://www.stats.gov.cn/sj/zxfb/202612/t20261209_1.html">Consumer prices</a>, <a href="https://www.stats.gov.cn/sj/zxfb/202612/t20261209_2.html">producer prices</a>, <a href="https://www.stats.gov.cn/sj/zxfb/202611/t20261130_3.html">manufacturing PMI</a>: National Bureau of Statistics of China (www.stats.gov.cn), releases in Chinese · <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html">Yuan (our cross-rate)</a>: European Central Bank · <a href="https://www.worldbank.org/en/research/commodity-markets">Gold (Pink Sheet, Nov 2026)</a>, <a href="https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG?locations=CN">annual real GDP growth</a>, <a href="https://data.worldbank.org/indicator/SL.UEM.TOTL.ZS?locations=CN">annual unemployment, ILO estimate</a>: World Bank, CC BY 4.0</i>
🔗 <a href="https://creator35lwb-web.github.io/MoatPillar/">Dashboard</a> · <a href="https://github.com/creator35lwb-web/MoatPillar">Open source</a>
<i>Information only, not financial advice.</i>`);
});

test('a daily post leaves the paused calls to the page, whatever the record holds', () => {
  for (const edition of ['US', 'CN']) {
    const {message, payload} = brief(edition), TEXT = 'Daily AI calls are paused. The figures below cover past calls only.\nCumulative score from Dec 21 to Dec 28: 2 of 3 calls right, 1 more too flat to judge.';
    assert.deepEqual(payload.sections.at(-1), {id: 'record', icon: '🎯', title: 'Track record', text: TEXT});
    for (const state of [{}, recordOf(), recordOf(CALLS[0]), recordOf(...CALLS)]) assert.equal(brief(edition, {state}).message, message);
    // The same holds for a brief with gaps, for one without a list of releases and for an outage.
    for (const change of [{change: {gold: undefined}}, {officialReleases: null}, {figures: {}}]) assert.doesNotMatch(brief(edition, change).message, /🎯|record|paused|\bcalls?\b/i);
  }
});

test('the page\'s file says the same as the post: every figure, change, day, sentence and credit, and the closing question', () => {
  for (const edition of ['US', 'CN']) {
    const written = brief(edition), {payload} = written, post = plain(written.message);
    assert.deepEqual(contractErrors(edition, payload), []);
    for (const {title, day, value, rows = [], links = [], text} of payload.sections.filter(({id}) => id !== 'record')) {
      for (const words of [title.toUpperCase(), day, value, text, ...rows.flatMap(row => [row.label, row.value, row.change, row.note, row.text]), ...links.flatMap(({lead, items}) => [lead, ...items.map(({name}) => name)])]) {
        if (words) assert.ok(post.includes(words), edition + ': ' + words);
      }
      for (const {items} of links) for (const {url} of items) assert.ok(written.message.includes('href="' + url + '"'));
    }
    for (const {supplied, name, note, licence, statement} of payload.credits) for (const words of [supplied.map(item => item.name).join(', ') + ': ' + name, note, licence?.name, statement]) if (words) assert.ok(post.includes(words), words);
    // A post asks one question. The page has the one about the stress index as well.
    const asked = payload.sections.filter(({ask}) => ask).map(({id, ask}) => [id, post.includes(ask)]);
    assert.deepEqual(asked, edition === 'US' ? [['stress', false], ['look', true]] : [['look', true]]);
    assert.deepEqual([payload.schemaVersion, payload.edition, payload.generatedAt, payload.dateLabel, payload.health, payload.figures], [3, edition, NOW[edition], 'Wednesday, December 30, 2026', HEALTHY, FIGURES[edition]]);
    assert.equal(written.commitMessage, 'Publish ' + edition + ' dashboard data - Wednesday, December 30, 2026');
    // The next brief may not go back behind a figure of this one, so the record keeps the period of each.
    const newest = Object.fromEntries(Object.entries(FIGURES[edition]).map(([key, {at}]) => [key, at]));
    assert.deepEqual(payload.officialReleases, {...LIST[edition], memory: {...MEMORY, plans: {}, newest}});
    const later = brief(edition, {officialReleases: {...LIST[edition], memory: {...MEMORY, newest: {gold: '2026-09', stranger: '2026-09'}}}}).payload.officialReleases.memory.newest;
    assert.deepEqual(later, {...newest, stranger: '2026-09'}, 'a newer period takes the place of the older one, and one that is not shown today stays');
    // The calls behind the record, with their results. What the market did on those days is an index's figure.
    assert.deepEqual(payload.history.map(({date, sentiment, result}) => [date, sentiment, result]), CALLS.map(({date, sentiment, result}) => [date, sentiment, result ?? null]));
    assert.deepEqual([payload.phase, payload.trackRecord], ['beta', {status: 'paused', since: '2026-12-21', upTo: '2026-12-28', hits: 2, misses: 1, flat: 1}]);
    assert.ok(!JSON.stringify(written).replace(JSON.stringify(written.state), '').includes('7.77'));
  }
});

// Each figure as the credits name it, and the publisher's own page for it, written down by hand (W90): the page of its own
// release or month where the brief knows it, a name that says so where the page shows whichever release is the newest, and
// the file and the month where the page only leads to them.
const PAGES = {
  US: {
    yields: ['Treasury yields', 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value_month=202612'],
    fedRange: ['Fed target range', 'https://www.federalreserve.gov/monetarypolicy/openmarket.htm'],
    stress: ['Financial stress', 'https://www.financialresearch.gov/financial-stress-index/'],
    dollar: ['Dollar index (newest release)', 'https://www.federalreserve.gov/releases/h10/current/'],
    gold: ['Gold (Pink Sheet, Nov 2026)', 'https://www.worldbank.org/en/research/commodity-markets'],
    oil: ['Oil (Pink Sheet, Nov 2026)', 'https://www.worldbank.org/en/research/commodity-markets'],
    gdp: ['GDP', 'https://www.bea.gov/news/2026/gdp-third-estimate-3rd-quarter-2026'],
    cpi: ['Consumer prices (newest release)', 'https://www.bls.gov/news.release/cpi.nr0.htm'],
    unemployment: ['Unemployment (newest release)', 'https://www.bls.gov/news.release/empsit.nr0.htm'],
  },
  CN: {
    bond: ['Government bond yield', 'https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=cn_ZH&nameType=1'],
    yuan: ['Yuan (our cross-rate)', 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html'],
    gold: ['Gold (Pink Sheet, Nov 2026)', 'https://www.worldbank.org/en/research/commodity-markets'],
    cpi: ['Consumer prices', 'https://www.stats.gov.cn/sj/zxfb/202612/t20261209_1.html'],
    ppi: ['Producer prices', 'https://www.stats.gov.cn/sj/zxfb/202612/t20261209_2.html'],
    pmi: ['Manufacturing PMI', 'https://www.stats.gov.cn/sj/zxfb/202611/t20261130_3.html'],
    gdp: ['Annual real GDP growth', 'https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG?locations=CN'],
    unemployment: ['Annual unemployment, ILO estimate', 'https://data.worldbank.org/indicator/SL.UEM.TOTL.ZS?locations=CN'],
  },
};
// Every figure that a brief may show, written down once more by hand (W89): its section, its label, its value with the
// unit, its day or period, and whom the brief credits for it. The code has one definition of each, and this is its check.
const SHOWN = {
  US: {
    yields: ['US Treasury', ['rates', '10-year Treasury', '4.94%', 'Dec 29'], ['rates', '2-year Treasury', '4.54%', 'Dec 29'], ['rates', '10-year less 2-year', '+0.40 percentage points', 'Dec 29']],
    fedRange: ['Federal Reserve', ['rates', 'Fed target range', '4.00–4.25%', 'since Dec 10']],
    stress: ['Office of Financial Research', ['stress', 'Global financial stress', '-1.40', 'Dec 25']],
    dollar: ['Federal Reserve', ['markets', 'US dollar, Fed broad index', '120.16', 'Dec 24 to Dec 25', '-0.20%']],
    gold: ['World Bank', ['markets', 'Gold, November average', '$3,500 per troy ounce', 'October average $3,600']],
    oil: ['World Bank', ['markets', 'Oil WTI, November average', '$80.50 per barrel', 'October average $82.25']],
    gdp: ['US Bureau of Economic Analysis', ['economy', 'Real GDP, annualized rate', '+3.1%', 'Q2 to Q3 2026, third estimate']],
    cpi: ['US Bureau of Labor Statistics', ['economy', 'Consumer prices, 12-month change', '+3.2%', 'Nov 2026']],
    unemployment: ['US Bureau of Labor Statistics', ['economy', 'Unemployment rate', '4.4%', 'Nov 2026']],
  },
  CN: {
    bond: ['中华人民共和国财政部 (Ministry of Finance)', ['rates', '10-year government bond yield', '1.62%', 'Dec 29']],
    yuan: ['European Central Bank', ['markets', 'Yuan per US dollar', '6.822', 'Yuan weaker against the dollar · Dec 28 to Dec 29 · a cross-rate that we calculate from the European Central Bank\'s euro rates', '+1.4%']],
    gold: ['World Bank', ['markets', 'Gold, November average', '$3,500 per troy ounce', 'October average $3,600']],
    cpi: ['National Bureau of Statistics of China (www.stats.gov.cn)', ['economy', 'Consumer prices, 12-month change', '+0.4%', 'Nov 2026']],
    ppi: ['National Bureau of Statistics of China (www.stats.gov.cn)', ['economy', 'Producer prices, 12-month change', '+4.1%', 'Nov 2026']],
    pmi: ['National Bureau of Statistics of China (www.stats.gov.cn)', ['economy', 'Manufacturing PMI', '49.8', 'Nov 2026']],
    gdp: ['World Bank', ['background', 'Real GDP, yearly change', '+4.93%', '2025 on 2024']],
    unemployment: ['World Bank', ['background', 'Unemployment rate, modeled ILO estimate', '4.71%', '2025']],
  },
};
const rowsOf = ({payload}) => payload.sections.flatMap(({id, title, day, value, rows = []}) => [...(value ? [[id, title, value, day]] : []),
  ...rows.map(row => [id, row.label, row.value, row.note ?? row.text, ...(row.change ? [row.change] : [])])]);
test('each figure alone: its label, its unit, its period, its credit and its page, and nothing of any other', () => {
  for (const [edition, figures] of Object.entries(SHOWN)) {
    assert.deepEqual(Object.keys(figures), Object.keys(FIGURES[edition]));
    for (const [key, [publisher, ...rows]] of Object.entries(figures)) {
      const alone = brief(edition, {figures: {[key]: FIGURES[edition][key]}, officialReleases: QUIET[edition]});
      assert.deepEqual([rowsOf(alone), alone.payload.credits.map(({name}) => name), alone.payload.health], [rows, [publisher], {status: 'DEGRADED', missing: NAMES[edition].filter(name => name !== nameOf(edition, key))}], edition + ' ' + key);
      const [said, url] = PAGES[edition][key];
      assert.deepEqual(alone.payload.credits[0].supplied, [{name: said, url}]);
      assert.ok(alone.message.includes('📎 <i><a href="' + url.replaceAll('&', '&amp;') + '">' + said + '</a>: ' + publisher), edition + ' ' + key);
      assert.deepEqual(contractErrors(edition, alone.payload), []);
    }
    assert.deepEqual(rowsOf(brief(edition)), Object.values(figures).flatMap(([, ...rows]) => rows), 'and all of them together');
  }
});
test('the page of a figure\'s own release counts only on its publisher\'s website: else its credit says where it leads', () => {
  const list = name => [name + ' (list of releases)', 'https://www.stats.gov.cn/sj/zxfb/'];
  const INSTEAD = {US: {gdp: ['GDP (newest release)', 'https://www.bea.gov/data/gdp/gross-domestic-product']}, CN: {cpi: list('Consumer prices'), ppi: list('producer prices'), pmi: list('manufacturing PMI')}};
  for (const [edition, pages] of Object.entries(INSTEAD)) for (const [key, [name, url]] of Object.entries(pages)) {
    const {page, ...figure} = FIGURES[edition][key];
    for (const other of [undefined, null, 7, '', page.replace('https:', 'http:'), page.replace(/www\.[^/]+/, 'www.example.org'), page + '"onclick="x', 'x' + page, page + '?a=<b>', url]) {
      const {payload, message} = brief(edition, {change: {[key]: {...figure, page: other}}}), found = payload.credits.flatMap(({supplied}) => supplied).find(item => item.name === name);
      assert.deepEqual([payload.figures[key], found?.url, contractErrors(edition, payload)], [figure, url, []], key + ' ' + other);
      assert.ok(message.includes('<a href="' + url + '">' + name + '</a>'));
    }
  }
});

test('words stay words: markup in a release is shown as typed, and only a web address becomes a link', () => {
  const post = (text, url) => brief('US', {officialReleases: {...LIST.US, items: [{...RELEASE, text, url}]}}), typed = 'Orders rose <b>0.7</b> percent & "more".';
  const {message, payload: {officialReleases: {items: [kept]}}} = post(typed, RELEASE.url);
  assert.ok(message.includes('• Orders rose &lt;b&gt;0.7&lt;/b&gt; percent &amp; "more". <a href="https://www.census.gov/durable">Census Bureau, Dec 23</a>\n'));
  assert.deepEqual([kept.text, kept.url], [typed, RELEASE.url]);
  for (const url of ['javascript:alert(1)', 'ftp://www.census.gov/durable', 'https://www.census.gov/"onclick="x', 'https://name:word@www.census.gov/', '//www.census.gov/durable', 7, null, undefined]) {
    const {message: plainPost, payload} = post(RELEASE.text, url);
    assert.ok(plainPost.includes('• ' + RELEASE.text + ' Census Bureau, Dec 23\n'), String(url));
    assert.equal(payload.officialReleases.items[0].url, null, String(url));
  }
});

test('what rounds to zero has no sign, no arrow and no direction', () => {
  const {dollar, yields} = FIGURES.US, {yuan} = FIGURES.CN;
  const us = brief('US', {change: {dollar: {...dollar, before: 120.161}, yields: {...yields, y2: 4.94}, stress: {at: '2026-12-25', value: -0.04}, cpi: {at: '2026-11', value: -0.04}, gdp: {at: '2026-Q3', value: 0}}});
  for (const line of ['US dollar, Fed broad index <code>120.16</code> • 0.00% ', '10-year less 2-year <code>0.00 percentage points</code>', '<code>-0.04</code> Close to the index\'s historical average, which is zero.',
    'Real GDP, annualized rate <code>0.0%</code> <i>(Q2 to Q3 2026)</i>', 'Consumer prices, 12-month change <code>0.0%</code>']) assert.ok(us.message.includes(line), line);
  const cn = brief('CN', {change: {yuan: {...yuan, before: 6.8225}, pmi: {at: '2026-11', value: 50}}});
  for (const line of ['Yuan per US dollar <code>6.822</code> • 0.0%\n<i>Yuan steady against the dollar · ', '\n<i>The PMI was at 50, the survey\'s line']) assert.ok(cn.message.includes(line), line);
  for (const [edition, written] of [['US', us], ['CN', cn]]) assert.deepEqual(contractErrors(edition, written.payload), []);
});

test('a change up and a change down: the arrow, the sign and the word agree', () => {
  for (const [before, line] of [[7, '▼ -2.5%\n<i>Yuan stronger'], [6.7, '▲ +1.8%\n<i>Yuan weaker']]) assert.ok(brief('CN', {change: {yuan: {...FIGURES.CN.yuan, before}}}).message.includes('<code>6.822</code> ' + line + ' against the dollar'), line);
  for (const [value, words] of [[2.5, '<code>+2.50</code> Above the index\'s historical average'], [-2.5, '<code>-2.50</code> Below the index\'s historical average']]) assert.ok(brief('US', {change: {stress: {at: '2026-12-25', value}}}).message.includes(words), words);
  for (const [value, word] of [[50.1, 'above'], [49.9, 'below']]) assert.ok(brief('CN', {change: {pmi: {at: '2026-11', value}}}).message.includes('<i>The PMI was ' + word + ' 50, '), word);
  // The curve gives a difference in points, and no word for it.
  for (const [y2, points] of [[5, '-0.06'], [4.45, '+0.49'], [4.44, '+0.50']]) assert.ok(brief('US', {change: {yields: {...FIGURES.US.yields, y2}}}).message.includes('10-year less 2-year <code>' + points + ' percentage points</code> <i>(Dec 29)</i>\n'), points);
  for (const edition of ['US', 'CN']) assert.doesNotMatch(plain(brief(edition).message), /\b(?:flat curve|inverted|normal|strain)\b/);
  // Without the level before there is one level and no change.
  assert.ok(brief('US', {change: {dollar: {at: '2026-12-25', value: 120.16}}}).message.includes('US dollar, Fed broad index <code>120.16</code> <i>(Dec 25)</i>\n'));
  assert.ok(brief('CN', {change: {yuan: {at: '2026-12-29', value: 6.82243}}}).message.includes('Yuan per US dollar <code>6.822</code> <i>(Dec 29, a cross-rate that we calculate from the European Central Bank\'s euro rates)</i>\nGold'));
  assert.ok(brief('CN', {change: {gold: {at: '2026-11', value: 3500}}}).message.includes('Gold, November average <code>$3,500 per troy ounce</code>\n\n'));
});

test('every period says which one it is, at the turn of a year as well', () => {
  for (const [at, estimate, note] of [['2026-Q3', 'advance', 'Q2 to Q3 2026, advance estimate'], ['2026-Q2', 'second', 'Q1 to Q2 2026, second estimate'], ['2026-Q3', undefined, 'Q2 to Q3 2026'], ['2026-Q3', 'final<b>', 'Q2 to Q3 2026']]) {
    const {message, payload} = brief('US', {change: {gdp: {at, value: 3.1, estimate}}});
    assert.ok(message.includes('Real GDP, annualized rate <code>+3.1%</code> <i>(' + note + ')</i>\n'), note);
    assert.deepEqual(contractErrors('US', payload), []);
  }
  const {message} = brief('US', {now: '2027-01-04T13:00:30.000Z', change: {gdp: {at: '2026-Q4', value: 2, estimate: 'advance'}, fedRange: {...FIGURES.US.fedRange, at: '2025-12-11'}}});
  // In January, December is last month. A day of a year ago or more names its year.
  for (const words of ['(Dec 29)', '(since Dec 11, 2025)', '(Q3 to Q4 2026, advance estimate)', '(Nov 2026)', 'accessed Jan 4, 2027', 'Monday, January 4, 2027']) assert.ok(plain(message).includes(words), words);
  assert.ok(brief('US', {now: '2027-05-04T13:00:30.000Z', change: {gdp: {at: '2027-Q1', value: 2}}}).message.includes('<i>(Q4 2026 to Q1 2027)</i>'));
  // The day of the brief, and the day we read a publisher, are Malaysia's.
  assert.ok(brief('US', {now: '2026-12-30T16:00:00.000Z'}).message.includes('<i>Thursday, December 31, 2026</i>') && brief('US', {now: '2026-12-30T16:00:00.000Z'}).message.includes('accessed Dec 31, 2026'));
});

test('a figure that was not read is left out with its publisher\'s credit, and so is a section that has none', () => {
  // The words of its own row, and the publisher when it supplies nothing else in these briefs.
  const OF = {
    US: {yields: ['10-year Treasury', 'US Treasury'], fedRange: ['Fed target range <code>'], stress: ['GLOBAL FINANCIAL STRESS', 'Office of Financial Research'], dollar: ['US dollar'], gold: ['Gold'], oil: ['Oil'],
      gdp: ['Real GDP', 'US Bureau of Economic Analysis'], cpi: ['Consumer prices'], unemployment: ['Unemployment']},
    CN: {bond: ['RATES', '财政部'], yuan: ['Yuan per', 'European Central Bank'], gold: ['Gold'], cpi: ['Consumer prices'], ppi: ['Producer prices'], pmi: ['PMI'], gdp: ['Real GDP'], unemployment: ['Unemployment']},
  };
  for (const [edition, figures] of Object.entries(OF)) {
    assert.deepEqual(Object.keys(figures), Object.keys(FIGURES[edition]));
    for (const [key, words] of Object.entries(figures)) {
      // The names come from the figures themselves, whatever the run says of its health.
      const written = brief(edition, {change: {[key]: undefined}, health: {status: 'DEGRADED', missing: ['another name']}});
      for (const word of words) {
        assert.ok(brief(edition).message.includes(word), word);
        assert.ok(!written.message.replace(/⚠️.*\n/, '').includes(word), edition + ' without ' + key + ': ' + word);
      }
      assert.ok(written.message.includes('\n\n' + PARTIAL(nameOf(edition, key))));
      assert.deepEqual([written.payload.health, contractErrors(edition, written.payload)], [{status: 'DEGRADED', missing: [nameOf(edition, key)]}, []]);
      assert.doesNotMatch(written.message, /undefined|NaN|null|\n\n\n/);
    }
  }
  // Without the bond's yield the closing question is another one, and the explanation goes with the figure it is about.
  assert.ok(brief('CN', {change: {bond: undefined}}).message.includes('\n<i>Can a business show a profit and still struggle to make its next payment? Which date and which account would you check?</i>\n'));
  assert.ok(!brief('CN', {change: {gdp: undefined, unemployment: undefined}}).message.includes('BACKGROUND'));
});

// The definition of a figure (W89): what does not fit it is neither printed nor published, and is named as missing.
const fits = (edition, key, figure) => {
  const written = brief(edition, {change: {[key]: figure}}), {health, figures} = written.payload, shown = Object.hasOwn(figures, key);
  assert.deepEqual([health.missing, contractErrors(edition, written.payload)], [shown ? [] : [nameOf(edition, key)], []], key + ' ' + JSON.stringify(figure));
  assert.equal(written.message.includes(PARTIAL(nameOf(edition, key))), !shown);
  return shown;
};
test('a figure stands only with a possible period that is not too old for it', () => {
  // For 30 December 2026: the oldest that still stands and the next older one, the newest that stands and the first to come.
  const AGES = {
    US: {yields: ['2026-12-23', '2026-12-22', '2026-12-30', '2026-12-31'], fedRange: ['1990-01-31', null, '2026-12-30', '2026-12-31'], stress: ['2026-12-16', '2026-12-15', '2026-12-30', '2026-12-31'],
      dollar: ['2026-12-14', '2026-12-13', '2026-12-30', '2026-12-31'], gold: ['2026-09', '2026-08', '2026-11', '2026-12'], oil: ['2026-09', '2026-08', '2026-11', '2026-12'],
      gdp: ['2026-Q2', '2026-Q1', '2026-Q3', '2026-Q4'], cpi: ['2026-06', '2026-05', '2026-11', '2026-12'], unemployment: ['2026-06', '2026-05', '2026-11', '2026-12']},
    // The PMI of a month comes out on its last day, or before a holiday.
    CN: {bond: ['2026-12-16', '2026-12-15', '2026-12-30', '2026-12-31'], yuan: ['2026-12-23', '2026-12-22', '2026-12-30', '2026-12-31'], gold: ['2026-09', '2026-08', '2026-11', '2026-12'],
      cpi: ['2026-06', '2026-05', '2026-11', '2026-12'], ppi: ['2026-06', '2026-05', '2026-11', '2026-12'], pmi: ['2026-06', '2026-05', '2026-12', '2027-01'], gdp: ['2024', '2023', '2025', '2026'], unemployment: ['2024', '2023', '2025', '2026']},
  };
  for (const [edition, ages] of Object.entries(AGES)) {
    assert.deepEqual(Object.keys(ages), Object.keys(FIGURES[edition]));
    for (const [key, [oldest, tooOld, newest, toCome]] of Object.entries(ages)) {
      const {beforeAt, before, ...alone} = FIGURES[edition][key], stands = at => fits(edition, key, {...alone, at});
      assert.deepEqual([oldest, newest].map(stands), [true, true], key);
      assert.deepEqual([tooOld ?? toCome, toCome].map(stands), [false, false], key);
      // No period at all, one of another kind, and days that no calendar has.
      const others = ['2026-12-29', '2026-11', '2026-Q3', '2025'].filter(at => at.length !== newest.length || at.includes('Q') !== newest.includes('Q'));
      for (const at of [...others, undefined, null, '', 'latest', 2026, ['2026-11'], '2026-02-30', '2026-13', '2026-00-10', '2026-Q5', '2026-11 ', ' 2025']) assert.equal(stands(at), false, key + ' ' + at);
    }
  }
  for (const [now, stands] of [['2027-01-20T08:30:30.000Z', true], ['2027-01-19T08:30:30.000Z', false]]) {
    assert.equal(brief('CN', {change: {pmi: {at: '2027-01', value: 49.8}}, now}).message.includes('Manufacturing PMI <code>49.8</code> <i>(Jan 2027)</i>'), stands, 'eleven days before its month is over, and twelve');
  }
});

test('a figure stands only with numbers that it can have, and a level only beside one that fits', () => {
  const RANGES = {
    US: {yields: {y10: [0, 25], y2: [0, 25]}, stress: {value: [-100, 100]}, dollar: {value: [20, 500]}, gold: {value: [1, 1e6]}, oil: {value: [1, 1e6]}, gdp: {value: [-50, 50]}, cpi: {value: [-20, 50]}, unemployment: {value: [0.1, 60]}},
    CN: {bond: {value: [0, 25]}, yuan: {value: [1, 100]}, gold: {value: [1, 1e6]}, cpi: {value: [-15, 15]}, ppi: {value: [-15, 15]}, pmi: {value: [30, 70]}, gdp: {value: [-50, 60]}, unemployment: {value: [0.1, 60]}},
  };
  for (const [edition, figures] of Object.entries(RANGES)) {
    for (const [key, numbers] of Object.entries(figures)) {
      const {beforeAt, before, ...alone} = FIGURES[edition][key];
      for (const [name, [low, high]] of Object.entries(numbers)) {
        for (const value of [low, high]) assert.equal(fits(edition, key, {...alone, [name]: value}), true, key + ' ' + value);
        for (const value of [low - 0.01, high + 0.01, Number.NaN, Infinity, String(alone[name]), null, undefined, [alone[name]]]) assert.equal(fits(edition, key, {...alone, [name]: value}), false, key + ' ' + value);
      }
    }
  }
  for (const [low, high, stands] of [[4, 4.25, true], [4, 5, true], [4, 5.01, false], [4.25, 4, false], [4, 4, false], [-0.25, 0, false], [undefined, 4.25, false], [4, undefined, false]]) assert.equal(fits('US', 'fedRange', {at: '2026-12-10', low, high}), stands, low + ' ' + high);
  for (const [edition, key, day, sameDay] of [['US', 'dollar', '2026-12-24', '2026-12-25'], ['CN', 'yuan', '2026-12-28', '2026-12-29'], ['US', 'gold', '2026-10', '2026-11'], ['US', 'oil', '2026-10', '2026-11'], ['CN', 'gold', '2026-10', '2026-11']]) {
    const {value} = FIGURES[edition][key], beside = (beforeAt, before) => fits(edition, key, {...FIGURES[edition][key], beforeAt, before});
    assert.deepEqual([value * 0.51, value * 1.99].map(before => beside(day, before)), [true, true], key);
    for (const before of [value * 0.49, value * 2.01, 0, null, undefined, String(value)]) assert.equal(beside(day, before), false, key + ' before: ' + before);
    for (const beforeAt of [sameDay, '2027-01-01', '2025', '', null, undefined]) assert.equal(beside(beforeAt, value), false, key + ' before: ' + beforeAt);
  }
  // Whatever else a figure carries stays behind, a level before it included where the brief has no place for one.
  const extra = {beforeAt: '2026-12-28', before: 1.6, change: '+1.2%', index: 'PLANTED'}, {message, payload} = brief('CN', {change: {bond: {...FIGURES.CN.bond, ...extra}}, figures: undefined});
  assert.equal(payload, null, 'no figures at all');
  assert.ok(message.includes('DATA OUTAGE'));
  const kept = brief('CN', {change: {bond: {...FIGURES.CN.bond, ...extra}}});
  assert.deepEqual([kept.payload.figures.bond, kept.message], [FIGURES.CN.bond, brief('CN').message]);
});

test('a US figure waits for its release: while that is open, neither the post nor the page has the figure, and both name it', () => {
  const NOTE = {gdp: 'BEA (GDP)', cpi: 'BLS (consumer prices)', unemployment: 'BLS (unemployment)'}, LABEL = {gdp: 'Real GDP', cpi: 'Consumer prices', unemployment: 'Unemployment'};
  for (const key of Object.keys(NOTE)) {
    for (const reason of ['unread', 'held', 'due', 'open']) {
      const officialReleases = {...LIST.US, checked: ['Federal Reserve', 'Census Bureau'], gaps: [NOTE[key]], pending: {[key]: reason}, notes: ['Not settled: ' + NOTE[key] + '.']};
      const {message, payload} = brief('US', {officialReleases});
      assert.deepEqual([Object.hasOwn(payload.figures, key), payload.health, contractErrors('US', payload)], [false, {status: 'DEGRADED', missing: [nameOf('US', key)]}, []]);
      assert.ok(message.includes(PARTIAL(nameOf('US', key))) && message.includes('<i>Not settled: ' + NOTE[key] + '.</i>') && !message.includes(LABEL[key]));
      // The two others stand.
      for (const other of Object.keys(LABEL)) assert.equal(sectionOf({payload}, 'economy').rows.some(({label}) => label.startsWith(LABEL[other])), other !== key, other);
    }
  }
  // Without a list, or with one that cannot be used, nothing says whether they are the newest: all three wait.
  for (const officialReleases of [undefined, null, 'none', [], {}, {items: 'none', notes: []}, {items: [], notes: null}, {items: [], notes: [], gaps: 'BEA'}, {items: [], notes: [], pending: 'gdp'}, {items: [], notes: [], pending: ['gdp']}]) {
    const {message, payload} = brief('US', {officialReleases});
    assert.deepEqual([payload.health.missing, sectionOf({payload}, 'economy'), contractErrors('US', payload)], [['GDP', 'consumer prices', 'unemployment'], undefined, []], JSON.stringify(officialReleases));
    assert.ok(message.includes(PARTIAL('GDP', 'consumer prices', 'unemployment') + '⚠️ <b>RELEASES UNAVAILABLE</b>') && !message.includes('ECONOMY'));
  }
  // China's monthly figures and its list are read from the same page, and its yearly figures wait for nothing.
  const {payload} = brief('CN', {officialReleases: undefined});
  assert.deepEqual(payload.health, HEALTHY);
});

// L's W90: a list that failed, but did not say which figures wait, let all three through.
test('a US figure waits when the list failed or names its publisher as a gap, whatever else the list says', () => {
  const ALL3 = ['GDP', 'consumer prices', 'unemployment'], failed = {status: 'failed', checked: [], notes: ['None listed: no publisher could be read.'], items: []};
  const partial = (...gaps) => ({...LIST.US, checked: ['another publisher'], gaps, notes: ['Not read: ' + gaps.join(', ') + '.']});
  for (const [list, missing] of [[{...failed, gaps: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS']}, ALL3], [{...failed, gaps: []}, ALL3], [failed, ALL3], [{...failed, gaps: ['BEA'], pending: {gdp: 'unread'}}, ALL3],
    [partial('BLS'), ALL3.slice(1)], [partial('BEA'), ['GDP']], [partial('BEA', 'BLS'), ALL3], [partial('BLS (unemployment)'), ['unemployment']], [partial('BLS (consumer prices, unemployment)'), ALL3.slice(1)], [partial('BEA (GDP)'), ['GDP']],
    [partial('BEA (GDP, personal income)'), ['GDP']], [partial('BEA (personal income)'), []], [partial('Federal Reserve', 'Census Bureau'), []]]) {
    for (const pending of [{}, undefined]) {
      const {message, payload} = brief('US', {officialReleases: {pending, ...list, memory: MEMORY}});
      assert.deepEqual([payload.health.missing, contractErrors('US', payload)], [missing, []], JSON.stringify(list));
      assert.ok(!missing.length || message.includes(PARTIAL(...missing)));
    }
  }
  // The gate goes by the same rule, so such a figure cannot be put back into the file.
  const {payload} = brief('US', {officialReleases: {...failed, gaps: ['BLS'], memory: MEMORY}});
  payload.figures.cpi = FIGURES.US.cpi;
  assert.ok(contractErrors('US', payload).includes('figures.cpi: does not belong here'));
  // What is no name of a gap holds nothing back, and stops nothing.
  for (const list of [{gaps: null}, {pending: null}, {gaps: [7, null]}]) assert.deepEqual(Object.keys(brief('US', {officialReleases: {...LIST.US, ...list}}).payload.figures), Object.keys(FIGURES.US), JSON.stringify(list));
  // In China's brief nothing waits for a list, unless the list itself says so.
  assert.deepEqual(brief('CN', {officialReleases: {...failed, gaps: ['National Bureau of Statistics'], memory: MEMORY}}).payload.health, HEALTHY);
});

test('an answer that is older than what an earlier brief had is not shown, whichever figure it is, and the record keeps the newer one', () => {
  for (const edition of ['US', 'CN']) for (const key of Object.keys(FIGURES[edition])) {
    const memory = {...MEMORY, newest: {[key]: 'newer', stranger: '2026-11'}}, {message, payload} = brief(edition, {officialReleases: {...QUIET[edition], pending: {[key]: 'older'}, memory}});
    assert.deepEqual([Object.hasOwn(payload.figures, key), payload.health.missing, payload.officialReleases.memory.newest[key], payload.officialReleases.memory.newest.stranger], [false, [nameOf(edition, key)], 'newer', '2026-11'], edition + ' ' + key);
    assert.ok(message.includes(PARTIAL(nameOf(edition, key))));
  }
});

test('an outage is told in the post and never published, also when a few figures were read', () => {
  const missing = Object.keys(FIGURES.US).slice(2);
  const {message, payload, logs} = brief('US', {change: Object.fromEntries(missing.map(key => [key, undefined])), health: {status: 'OUTAGE', missing}});
  assert.ok(message.includes('\n\n🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief: ' + NAMES.US.slice(2).join(', ') + '.\n\n🏦 <b>RATES</b>\n10-year Treasury '));
  assert.equal(payload, null);
  assert.match(logs.join('\n'), /\[MarketPulse\]\[PUBLISH-GUARD\] dashboard publish SKIPPED \(figures=2, health=OUTAGE\)/);
  // A run that does not say how it went is not published either.
  for (const _health of [undefined, null, {}, {status: 'ok', missing: []}]) assert.equal(brief('US', {_health}).payload, null);
});

test('the record counts what was graded, and a paused day adds nothing', () => {
  const told = (...calls) => sectionOf(brief('US', {state: recordOf(...calls)}), 'record').text, PAUSED = 'Daily AI calls are paused.', counted = words => PAUSED + ' The figures below cover past calls only.\n' + words;
  assert.equal(told(), PAUSED);
  assert.equal(told(call('2026-12-28')), PAUSED);
  assert.equal(told(call('2026-12-24', 'flat', '2026-12-28')), PAUSED);
  assert.equal(told(...CALLS.slice(0, 2)), counted('Cumulative score from Dec 21 to Dec 23: 1 of 2 calls right.'));
  assert.equal(told(...CALLS), counted('Cumulative score from Dec 21 to Dec 28: 2 of 3 calls right, 1 more too flat to judge.'));
  // A call or a grade from before the beta is not part of it, and a record that cannot be read breaks nothing.
  const {phase, ...before} = CALLS[0];
  assert.equal(phase, 'beta');
  assert.equal(told(before, ...CALLS.slice(1, 2)), counted('Cumulative score from Dec 22 to Dec 23: 0 of 1 calls right.'));
  assert.equal(told({...CALLS[0], scoredDate: 'PLANTED', priorDate: 'PLANTED'}), counted('Cumulative score: 1 of 1 calls right.'));
  for (const state of [{}, {mpLedger: null, mpTrackRecord: 7}, {mpTrackRecord: {US: 'x'}}]) assert.equal(sectionOf(brief('US', {state}), 'record').text, PAUSED);
  // The same record a week later, after seven briefs without a call.
  const later = brief('US', {now: '2027-01-06T13:00:30.000Z', change: {yields: undefined}});
  assert.equal(sectionOf(later, 'record').text, told(...CALLS));
  assert.deepEqual(later.state, recordOf(...CALLS));
});

test('of what a run carries, only its figures, its releases and its health are read', () => {
  // The fields of the briefs before W80, and an answer of the AI, as an old run carries them.
  const OLD = {sp500: 'PLANTED', sp500Change: 'PLANTED', lpr1y: 'PLANTED', fearGreedValue: 'PLANTED', headlinesList: ['PLANTED'], headlinesLinks: ['https://planted.example/'], watchlistSummary: 'PLANTED', stockDetails: [{name: 'PLANTED'}],
    longTermReading: {verdict: 'PLANTED'}, analysis: 'PLANTED', text: 'PLANTED', sentiment: 'PLANTED', trackRecordAccuracy: 'PLANTED', _verification: {approved: true, status: 'PASS'}, dashboardJson: 'PLANTED'};
  for (const edition of ['US', 'CN']) {
    const {message, payload} = brief(edition, OLD), clean = brief(edition);
    assert.deepEqual([message, payload], [clean.message, clean.payload]);
    // Among the figures too: one that has no definition is not there for the brief.
    const among = brief(edition, {change: {sp500: {at: '2026-12-29', value: 6789.01}, constructor: {at: '2026-12-29', value: 1}}});
    assert.deepEqual([among.message, among.payload], [clean.message, clean.payload]);
    // An old run started again by hand has no figure of the new kind: an outage, without one of its values.
    const again = writeBrief(edition, {...OLD, _health: {status: 'OK', missing: [], suspect: []}}, {now: NOW[edition]});
    assert.ok(again.message.includes('🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief: ' + NAMES[edition].join(', ') + '.\n\n⚠️ <b>RELEASES UNAVAILABLE</b>'));
    assert.ok(again.message.includes('<i>No source could be read for this brief.</i>'));
    assert.ok(!/PLANTED|planted/.test(again.message));
    assert.equal(again.payload, null);
  }
});

test('of several items the last that has a value stands, and an empty one takes nothing away', () => {
  for (const edition of ['US', 'CN']) {
    const write = (...items) => { const {message, payload} = writeBrief(edition, items, {now: NOW[edition], state: recordOf(...CALLS)}); return [message, payload]; };
    const run = {figures: FIGURES[edition], officialReleases: LIST[edition], _health: HEALTHY}, none = {figures: null, officialReleases: 'text', _health: []};
    const earlier = {figures: {gold: {...GOLD, value: 4321}}, officialReleases: {...LIST[edition], items: [], notes: ['PLANTED']}, _health: {status: 'OUTAGE', missing: ['PLANTED']}};
    assert.deepEqual(write(earlier, run, {}, none), write(run));
  }
});
