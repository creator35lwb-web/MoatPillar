// Every publisher that a brief asks, answering in its own format with made-up figures. The formats were read from the
// publishers on 30 December 2026. No answer of theirs is kept in this repository.
const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const isoDay = (now, daysAgo = 0) => new Date(now - daysAgo * DAY).toISOString().slice(0, 10);
export const monthBefore = (now, months) => new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - months, 1)).toISOString().slice(0, 7);
// The last `count` weekdays before a run, the oldest first.
export function weekdays(now, count) {
  const days = [];
  for (let ago = 1; days.length < count; ago++) if (![0, 6].includes(new Date(now - ago * DAY).getUTCDay())) days.unshift(isoDay(now, ago));
  return days;
}

// ---- The formats ----
// [day, 2-year yield, 10-year yield]. A maturity that was not sold that day has an empty tag.
export function treasuryXml(days) {
  const maturity = (name, value) => (value === null ? `<d:${name} m:type="Edm.Double" m:null="true" />` : `<d:${name} m:type="Edm.Double">${value}</d:${name}>`);
  return '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n<title type="text">DailyTreasuryYieldCurveRateData</title>\n' + days.map(([day, y2, y10]) =>
    `<entry>\n<title type="text"></title>\n<content type="application/xml">\n<m:properties>\n<d:NEW_DATE m:type="Edm.DateTime">${day}T00:00:00</d:NEW_DATE>\n`
    + ['BC_1YEAR', 'BC_2YEAR', 'BC_10YEAR'].map((name, i) => maturity(name, [4.4, y2, y10][i])).join('\n') + '\n</m:properties>\n</content>\n</entry>').join('\n') + '\n</feed>';
}
// [[2026, [['December 10', 25, 0, '4.00-4.25'], …]], …], the newest first.
export const fedChanges = years => '<h3>The Federal Reserve\'s actions</h3>' + years.map(([year, changes]) => `<p class="nospace"><a id="${year}" name="${year}">&nbsp;</a></p>\n<h4>${year}</h4>\n<table class="pubtables">\n<thead><tr>`
  + ['Date', 'Increase', 'Decrease', 'Level (%)'].map(name => `<th class="colhead">${name}</th>`).join('') + '</tr></thead>\n<tbody>' + changes.map(([day, ...cells]) =>
    `<tr>\n<td class="bold stub" nowrap="nowrap" scope="row">${day}</td>\n` + cells.map(cell => `<td class="stub" nowrap="nowrap">${cell}</td>`).join('\n') + '\n</tr>').join('\n') + '</tbody></table>').join('\n');
// ['Dec. 21', '125.70'], five days a week; "ND" on a holiday.
export function dollarTable(released, days) {
  const cells = values => values.map((value, i) => `<td headers="a${i + 3} a1 r1">     ${value} </td>`).join('\n');
  return `<div class="dates">Release Date: ${released}    </div>\n<table class="statistics"><thead><tr>\n<th id="a1" colspan="1">COUNTRY</th>\n<th id="a2">CURRENCY</th>\n`
    + days.map(([day], i) => `<th id="a${i + 3}">      ${day} </th>`).join('\n') + '\n</tr></thead>\n<tr>\n<th id="r1" headers="a1"> *AUSTRALIA </th>\n<td headers="a2 a1 r1">DOLLAR   </td>\n' + cells(days.map(() => '0.6500'))
    + '\n</tr>\n<tr>\n<th class="shadestub2" id="r1" headers="a1">1) BROAD                    </th>\n<td headers="a2 a1 r1">JAN06=100</td>\n' + cells(days.map(([, value]) => value))
    + '\n</tr>\n<tr>\n<th class="shadestub2" id="r1" headers="a1">2) AFE                      </th>\n<td headers="a2 a1 r1">JAN06=100</td>\n' + cells(days.map(() => '119.0000')) + '\n</tr></table>';
}
export const stressTable = days => 'Date,OFR FSI,Credit,Equity valuation,Safe assets,Funding,Volatility,United States,Other advanced economies,Emerging markets\n'
  + days.map(([day, value]) => [day, value, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1].join(',')).join('\n') + '\n';
// "December 23, 2026".
export const inWords = time => new Date(time).toLocaleDateString('en-US', {timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric'});
// The BEA's page for a statistic shows its newest release with the day it came out ("December 23, 2026"), and the day of
// the next one: four weeks later, unless a test says otherwise. tiles: ['Q3 2026 (3rd)', '+3.1%'].
export const beaCard = ({title, released, next = inWords(Date.parse(released + ' UTC') + 28 * DAY), text, path, tiles = []}) => '<div class="panel panel-default panel-shadow card card-news-release">\n<h2 class="panel-title">\n<div class="field field--type-string field--item">'
  + title + '</div>\n</h2>\n<table class="bea-special table-invisible"><tbody>\n' + tiles.map(pair => '<tr class="item-fact-row">' + pair.map(cell => `<td>\n<div class="field field--type-string field--item">${cell}</div>\n</td>`).join('') + '</tr>').join('\n')
  + `\n</tbody></table>\n<p>\n${text}\n</p>\n<a class="btn btn-default btn-block" href="${path}">\nCurrent Release\n</a>\n<div class="release-dates"><ul><li data-list-item-id="e2"><strong>Current release:</strong>&nbsp;${released}</li>`
  + (next ? `<li data-list-item-id="e0"><strong>Next release:</strong>&nbsp;${next}</li>` : '') + '</ul></div>\n</div>\n<p>Real GDP: Percent Change from Preceding Quarter</p>';
// The release's own page, with its hour in the first line.
export function beaOwnPage({title, released, clock = '8:30 a.m.'}) {
  const zone = /^(?:November|December|January|February)/.test(released) ? 'EST' : 'EDT';
  return `<html><head><title>${title} | U.S. Bureau of Economic Analysis (BEA)</title></head><body><h1>News Release</h1><div class="row release-embargo"><div class="field field--name-field-release-date field--item">`
    + `EMBARGOED UNTIL RELEASE AT ${clock} ${zone}, Wednesday, ${released}</div></div><h1>${title} </h1></body></html>`;
}
// The own page of one of these cards, by its address.
export const ownPageAmong = cards => url => {
  const card = cards.find(({path}) => path && url === 'https://www.bea.gov' + path);
  return card && beaOwnPage(card);
};
// {'2026-11': 330, …}, the newest first.
export const laborSeries = (id, months) => JSON.stringify({status: 'REQUEST_SUCCEEDED', responseTime: 17, message: [], Results: {series: [{seriesID: id, data: Object.entries(months)
  .map(([at, value], i) => ({year: at.slice(0, 4), period: 'M' + at.slice(5), periodName: MONTHS[Number(at.slice(5)) - 1], ...(i ? {} : {latest: 'true'}), value: String(value), footnotes: [{}]}))}]}});
export const bondTable = days => JSON.stringify({heList: days.map(([day, tenYear]) => ({workTime: day, threeMonth: '', twoYear: '', tenYear: String(tenYear), thirtyYear: null, qxmc: '国债'}))});
// [day, dollars, yuan] per euro, oldest first: the bank's file lists the newest day first, among other currencies.
export function ecbRates(days) {
  const day = ([date, usd, cny]) => `<Cube time="${date}"><Cube currency="USD" rate="${usd}"/><Cube currency="JPY" rate="173.57"/><Cube currency="CNY" rate="${cny}"/><Cube currency="HKD" rate="8.3012"/></Cube>`;
  return '<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope><gesmes:subject>Reference rates</gesmes:subject><Cube>' + days.map(day).reverse().join('') + '</Cube></gesmes:Envelope>';
}
// ['2025', 4.9], the newest first. A year without a figure yet is listed with null.
export const yearlyRows = rows => JSON.stringify([{page: 1, pages: 14, per_page: 5, total: 66, sourceid: '2', lastupdated: '2026-12-16'},
  rows.map(([date, value]) => ({indicator: {id: 'X', value: 'X'}, country: {id: 'CN', value: 'China'}, countryiso3code: 'CHN', date, value, unit: '', obs_status: '', decimal: 1}))]);

export const feed = (...items) => '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Releases</title>' + items.join('') + '</channel></rss>';
export const item = ({title, text = '', at, link = 'https://www.census.gov/release'}) =>
  `<item name="x"><title>${title}</title><link>${link}</link><description><![CDATA[${text}]]></description><pubDate>${at}</pubDate></item>`;
// One page of the statistics bureau's list, newest first: [day, title, id]. Each release stands there twice, for wide
// screens and for narrow ones. A row without a day has an empty one.
export const listing = (...releases) => '<ul class="nav"><li><a href="/">首页</a></li></ul><ul>' + releases.map(([day, title, id = 't' + day.replaceAll('-', '') + '_1']) => '<li>' + ['fl pc_1600', 'fl mhide pc1200']
  .map(look => `\n<a class="${look}" href="./${day.slice(0, 7).replace('-', '')}/${id}.html" target="_blank" title='${title}'>\n${title}\n</a>`).join('') + `\n<span>\n${day}\n</span></li>`).join('') + '</ul>';
// A release's own page: its time stands in the head, as in "2026/12/27 09:30".
export const releasePage = (time, ...sentences) => '<html><head><meta name="PubDate" content="' + time + '"></head><body><p>' + sentences.join('</p><p>') + '</p></body></html>';

// Our own copy of the World Bank's monthly averages.
export const pricesFile = (now, gold = [3500, 3600], oil = [80.5, 82.25]) => {
  const months = ([value, before]) => ({at: monthBefore(now, 1), value, beforeAt: monthBefore(now, 2), before});
  return {schemaVersion: 1, prices: {gold: months(gold), oil: months(oil)}};
};

// ---- Where they answer ----
// The only addresses a brief may ask. The files of ours have two: as committed, and as the website serves them.
export const ADDRESSES = {
  US: {treasury: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=',
    fedRange: 'https://www.federalreserve.gov/monetarypolicy/openmarket.htm', dollar: 'https://www.federalreserve.gov/releases/h10/current/',
    fed: 'https://www.federalreserve.gov/feeds/press_monetary.xml', statement: 'https://www.federalreserve.gov/newsevents/pressreleases/',
    stress: 'https://www.financialresearch.gov/financial-stress-index/data/fsi.csv', census: 'https://www.census.gov/economic-indicators/indicator.xml',
    gdp: 'https://www.bea.gov/data/gdp/gross-domestic-product', income: 'https://www.bea.gov/data/income-saving/personal-income', own: 'https://www.bea.gov/news/',
    cpi: 'https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0', unemployment: 'https://api.bls.gov/publicAPI/v1/timeseries/data/LNS14000000'},
  CN: {bond: 'https://yield.chinabond.com.cn/cbweb-czb-web/czb/historyQuery?', yuan: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml',
    gdp: 'https://api.worldbank.org/v2/country/CHN/indicator/NY.GDP.MKTP.KD.ZG?', unemployment: 'https://api.worldbank.org/v2/country/CHN/indicator/SL.UEM.TOTL.ZS?',
    bureau: 'https://www.stats.gov.cn/sj/zxfb/'},
  weekly: {},
};
export const COMMITTED = 'https://raw.githubusercontent.com/creator35lwb-web/MoatPillar/main/docs/data/', SERVED = 'https://creator35lwb-web.github.io/MoatPillar/data/';
const FILES = {'monthly-prices.json': 'prices', 'calendar.json': 'calendar', 'latest-us.json': 'lastUs', 'latest-cn.json': 'lastCn'};
// The name under which a test changes the answer, or undefined for an address that no brief may ask.
export function nameOf(edition, url) {
  const place = [COMMITTED, SERVED].find(start => url.startsWith(start));
  return place ? FILES[url.slice(place.length)] : Object.keys(ADDRESSES[edition]).find(name => url.startsWith(ADDRESSES[edition][name]));
}

export const refused = Object.assign(new Error('Request failed with status code 429'), {code: 'ERR_BAD_REQUEST'});
// The last brief knew every publisher, and its list began with it: on such a day nothing is new.
export const lastBrief = (now, {since = now - DAY, shown = {}, months} = {}) => ({generatedAt: new Date(now - DAY).toISOString(), officialReleases: {status: 'quiet', checked: ['Federal Reserve', 'BEA', 'Census Bureau', 'BLS'],
  notes: [], items: [], memory: {since: new Date(since).toISOString(), shown, months: months ?? {'Consumer prices (CPI)': named(monthBefore(now, 1)), Unemployment: named(monthBefore(now, 1))}}}});
const named = month => MONTHS[Number(month.slice(5)) - 1].slice(0, 3) + ' ' + month.slice(0, 4);

const OLD = 'Fri, 01 May 2026 08:30:00 EDT';
// Monday's table holds the five days of the week before it.
function dollarOf(now) {
  const monday = now - ((new Date(now).getUTCDay() + 6) % 7) * DAY, spoken = (time, short) => {
    const month = MONTHS[new Date(time).getUTCMonth()];
    return (short ? month.slice(0, 3) + '.' : month) + ' ' + new Date(time).getUTCDate();
  };
  return dollarTable(spoken(monday) + ', ' + new Date(monday).getUTCFullYear(), [120, 120.2, 120.3, 120.4, 120.16].map((value, i) => [spoken(monday - (7 - i) * DAY, true), value.toFixed(4)]));
}
// The Federal Reserve's page lists a change of its range once its first day has come.
const RANGES = [[2026, [['December 10', 25, 0, '4.00-4.25'], ['September 17', 25, 0, '3.75-4.00']]], [2025, [['December 11', 0, 25, '3.50-3.75']]]];
const rangesBy = now => RANGES.map(([year, changes]) => [year, changes.filter(([day]) => Date.parse(day + ', ' + year + ' UTC') <= now)]).filter(([, changes]) => changes.length);
const GDP_CARD = {title: 'GDP (Third Estimate), 3rd Quarter 2026', released: 'December 23, 2026', path: '/news/2026/gdp-third-estimate', tiles: [['Q3 2026 (3rd)', '+3.1%'], ['Q2 2026', '+2.2%']],
  text: 'Real gross domestic product (GDP) increased at an annual rate of 3.1 percent in the third quarter of 2026 (July, August, and September), according to the third estimate released today by the U.S. Bureau of Economic Analysis (BEA).'};
const INCOME_CARD = {title: 'Personal Income and Outlays, November 2026', released: 'December 23, 2026', path: '/news/2026/personal-income-november-2026', tiles: [['November 2026', '+0.3%']],
  text: 'Personal income increased $90.0 billion (0.3 percent at a monthly rate) in November, according to estimates released today by the U.S. Bureau of Economic Analysis (BEA).'};
const ORDINARY = {
  US: now => ({
    treasury: url => treasuryXml(weekdays(now, 5).filter(day => day.startsWith(url.slice(-6, -2) + '-' + url.slice(-2))).map((day, i) => [day, 4.5 + i / 100, 4.9 + i / 100])),
    fedRange: fedChanges(rangesBy(now)),
    dollar: dollarOf(now), stress: stressTable(weekdays(now, 6).slice(0, -2).map((day, i) => [day, (-1.1 - i / 10).toFixed(2)])),
    gdp: beaCard(GDP_CARD), income: beaCard(INCOME_CARD), own: ownPageAmong([GDP_CARD, INCOME_CARD]),
    cpi: laborSeries('CUUR0000SA0', {'2026-11': 330, '2026-10': 329.5, '2025-12': 321, '2025-11': 320}), unemployment: laborSeries('LNS14000000', {'2026-11': 4.4, '2026-10': 4.3}),
    fed: feed(item({title: 'Federal Reserve issues FOMC statement', at: OLD, link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20260501a.htm'})),
    census: feed(item({title: 'New Home Sales', at: OLD, text: '<p><br>March 2026: 1.0% Change<br></p>'})), statement: refused,
  }),
  CN: now => ({
    bond: bondTable(weekdays(now, 3).map((day, i) => [day, 1.6 + i / 100]).reverse()), yuan: ecbRates(weekdays(now, 3).map((day, i) => [day, 1.07, 7.1 + i / 10])),
    gdp: yearlyRows([['2026', null], ['2025', 4.9321], ['2024', 5.1]]), unemployment: yearlyRows([['2025', 4.713], ['2024', 4.8]]),
    list: [listing(['2026-12-09', '2026年11月份居民消费价格同比上涨0.4%', 't20261209_1'], ['2026-12-09', '2026年11月份工业生产者出厂价格同比上涨4.1%环比下降0.3%', 't20261209_2'], ['2026-11-30', '2026年11月中国采购经理指数运行情况', 't20261130_3'])],
    pages: {t20261130_3: releasePage('2026/11/30 09:30', '11 月份，制造业采购经理指数（ PMI ）为 49.8% ，比上月上升 0.1 个百分点。', '11 月份，非制造业商务活动指数为 50.3% ，与上月持平。')},
  }),
  weekly: () => ({}),
};

// Answers a run on an ordinary day without releases. `changes` replaces answers by name: with a text, an error, or a
// function of the address. For the bureau, `list` holds its pages and `pages` its releases by their id. An address that
// no brief may ask is refused and kept in `respond.unknown`.
export function publishers(edition, now, changes = {}) {
  const answers = {...ORDINARY[edition](now), prices: pricesFile(now), calendar: {events: [], notices: []}, lastUs: lastBrief(now), lastCn: lastBrief(now), ...changes}, unknown = [];
  function bureau(url) {
    const path = url.slice(ADDRESSES.CN.bureau.length), page = /([^/]+)\.html$/.exec(path)?.[1];
    if (/^\d{6}\//.test(path)) return answers.pages[page];
    return answers.list[page ? Number(page.replace('index_', '')) : 0] ?? listing();
  }
  function respond({url}) {
    const name = nameOf(edition, url);
    if (!name) unknown.push(url);
    let answer = name === 'bureau' ? bureau(url) : answers[name];
    if (typeof answer === 'function') answer = answer(url);
    if (answer === undefined) answer = new Error('HTTP 404 for ' + url);
    if (answer instanceof Error) throw answer;
    return typeof answer === 'string' ? answer : JSON.stringify(answer);
  }
  return Object.assign(respond, {unknown});
}
