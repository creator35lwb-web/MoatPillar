import test from 'node:test';
import assert from 'node:assert/strict';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {ADDRESSES, COMMITTED, SERVED, beaCard, bondTable, dollarTable, fedChanges, laborSeries, pricesFile, publishers, refused, stressTable, treasuryXml, yearlyRows} from './helpers/publishers.mjs';

// W80. The figures of a brief come from publishers that let everyone reuse them. Each is read in the publisher's own
// format and stands with the day or the period it is about. What cannot be read is named, and never replaced.
// China's monthly figures have their own tests in w62-china-monthly.test.mjs, and the yuan in w71-dated-yuan.test.mjs.
const RUN = {US: Date.parse('2026-12-30T13:00:30Z'), CN: Date.parse('2026-12-30T08:30:30Z')};
async function read(edition, changes = {}, {now = RUN[edition], edit} = {}) {
  const respond = publishers(edition, now, changes), run = await runFetch(edition, respond, now, edit);
  assert.deepEqual(respond.unknown, [], 'only the publishers of this edition are asked');
  return run;
}
const figure = async (edition, key, changes, options) => (await read(edition, changes, options)).data.figures[key];
// The brief goes on without the figure, names it as readers know it, and its log says why.
async function missing(edition, label, changes, reason, options) {
  const {data, logs} = await read(edition, changes, options);
  assert.deepEqual([data._health.status, data._health.missing], ['DEGRADED', [label]]);
  assert.match(data._health.failed.find(({source}) => source === label).msg, reason);
  assert.ok(logs.some(line => line.startsWith('🔴 [MarketPulse][FETCH-FAIL] ' + label + ' :: ')));
}

test('US: nine figures, each with its day or period, from thirteen requests without a key', async () => {
  const {data, asked, requested, logs} = await read('US');
  assert.deepEqual(data.figures, {
    yields: {at: '2026-12-29', y2: 4.54, y10: 4.94}, fedRange: {at: '2026-12-10', low: 4, high: 4.25}, stress: {at: '2026-12-25', value: -1.4},
    dollar: {at: '2026-12-25', value: 120.16, beforeAt: '2026-12-24', before: 120.4},
    gold: {at: '2026-11', value: 3500, beforeAt: '2026-10', before: 3600}, oil: {at: '2026-11', value: 80.5, beforeAt: '2026-10', before: 82.25},
    gdp: {at: '2026-Q3', value: 3.1, estimate: 'third', page: 'https://www.bea.gov/news/2026/gdp-third-estimate'}, cpi: {at: '2026-11', value: 3.1}, unemployment: {at: '2026-11', value: 4.4},
  });
  assert.deepEqual([data._health.status, data._health.failed, data._health.missing, data.officialReleases.status], ['OK', [], [], 'quiet']);
  const {treasury, fedRange, stress, dollar, gdp, cpi, unemployment, fed, census, income} = ADDRESSES.US;
  assert.deepEqual(asked, [treasury + '202612', fedRange, stress, dollar, COMMITTED + 'monthly-prices.json', gdp, cpi, unemployment, COMMITTED + 'latest-us.json', COMMITTED + 'calendar.json', fed, income, census]);
  // As text, or n8n hands over what is JSON already parsed. Nothing in a request says who asks.
  for (const options of requested) assert.deepEqual(options, {method: 'GET', url: options.url, timeout: 20000, encoding: 'text'});
  assert.ok(logs.includes('✅ [MarketPulse][DATA-HEALTH] OK - all 9 figures read'));
});

test('China: eight figures, each with its day or period, from nine requests without a key', async () => {
  const {data, asked} = await read('CN');
  assert.deepEqual(data.figures, {
    bond: {at: '2026-12-29', value: 1.62}, yuan: {at: '2026-12-29', value: 6.82243, beforeAt: '2026-12-28', before: 6.728972}, gold: {at: '2026-11', value: 3500, beforeAt: '2026-10', before: 3600},
    cpi: {at: '2026-11', value: 0.4, page: ADDRESSES.CN.bureau + '202612/t20261209_1.html'}, ppi: {at: '2026-11', value: 4.1, page: ADDRESSES.CN.bureau + '202612/t20261209_2.html'},
    pmi: {at: '2026-11', value: 49.8, nonMfg: 50.3, page: ADDRESSES.CN.bureau + '202611/t20261130_3.html'}, gdp: {at: '2025', value: 4.9321}, unemployment: {at: '2025', value: 4.713},
  });
  assert.deepEqual([data._health.status, data._health.failed, data._health.missing, data.officialReleases.status], ['OK', [], [], 'quiet']);
  const {bond, yuan, bureau, gdp, unemployment} = ADDRESSES.CN, from = address => asked.filter(url => url.startsWith(address)).length;
  assert.deepEqual([asked.length, ...[bond, yuan, COMMITTED + 'monthly-prices.json', bureau, gdp, unemployment, COMMITTED + 'latest-cn.json', COMMITTED + 'calendar.json'].map(from)], [9, 1, 1, 1, 2, 1, 1, 1, 1]);
});

test('Treasury yields: the newest day that has both maturities, and never one to come', async () => {
  const days = [['2026-12-24', 4.5, 4.9], ['2026-12-28', 4.51, 4.91], ['2026-12-29', 4.52, null], ['2026-12-31', 4.6, 5]];
  assert.deepEqual(await figure('US', 'yields', {treasury: treasuryXml(days)}), {at: '2026-12-28', y2: 4.51, y10: 4.91});
  assert.deepEqual(await figure('US', 'yields', {treasury: treasuryXml([['2026-12-23', 4.5, 4.9]])}), {at: '2026-12-23', y2: 4.5, y10: 4.9}, 'a week old is still shown, with its day');
  await missing('US', 'Treasury yields', {treasury: treasuryXml([['2026-12-22', 4.5, 4.9]])}, /^the newest figure is from 2026-12-22$/);
  for (const answer of ['<html>Service unavailable</html>', treasuryXml([]), treasuryXml([['2026-12-29', 0, 0]])]) await missing('US', 'Treasury yields', {treasury: answer}, /^no dated figure in the answer$/);
  await missing('US', 'Treasury yields', {treasury: refused}, /429/);
});

test('Treasury yields: the month before is asked on the first days of a month, and New York decides which month it is', async () => {
  const lists = {'202612': treasuryXml([['2026-12-30', 4.5, 4.9], ['2026-12-31', 4.55, 4.95]]), '202701': treasuryXml([])};
  const months = ({asked}) => asked.filter(url => url.startsWith(ADDRESSES.US.treasury)).map(url => url.slice(-6));
  const newYear = await read('US', {treasury: url => lists[url.slice(-6)]}, {now: Date.parse('2027-01-01T13:00:30Z')});
  assert.deepEqual([newYear.data.figures.yields.at, months(newYear)], ['2026-12-31', ['202701', '202612']]);
  // 02:00 in Greenwich on 1 January is still 31 December there.
  assert.deepEqual(months(await read('US', {treasury: url => lists[url.slice(-6)]}, {now: Date.parse('2027-01-01T02:00:00Z')})), ['202612']);
});

test('the Federal Reserve\'s range is that of its newest change, whatever the order of the list', async () => {
  const range = changes => figure('US', 'fedRange', {fedRange: fedChanges(changes)});
  assert.deepEqual(await range([[2027, []], [2026, [['March 19', 0, 25, '3.50-3.75'], ['September 17', 25, 0, '3.75–4.00']]], [2025, [['December 11', 0, 25, '3.75-4.00']]]]), {at: '2026-09-17', low: 3.75, high: 4});
  assert.deepEqual(await range([[2020, [['March 16', 0, 100, '0.00-0.25'], ['March 3', 0, 50, '1.00-1.25']]]]), {at: '2020-03-16', low: 0, high: 0.25});
  // Until 2008 the target was one number: no range.
  for (const [answer, reason] of [[fedChanges([[2006, [['June 29', 25, 0, '5.25']]]]), /^no rate change/], ['<h4>Policy tools</h4>', /^no rate change/],
    [fedChanges([[2026, [['December 10', 25, 0, '4.00-42.5']]]]), /^no rate change/], [fedChanges([[2026, [['December 10', 25, 0, '4.00-6.25']]]]), /^no usable range/],
    [fedChanges([[2026, [['December 10', 25, 0, '4.25-4.00']]]]), /^no usable range/], [fedChanges([[2026, [['Smarch 10', 25, 0, '4.00-4.25']]]]), /^no date in "Smarch 10"$/]]) {
    await missing('US', 'Fed target range', {fedRange: answer}, reason);
  }
});

test('the dollar index: a holiday is no day, and the turn of the year is read right', async () => {
  const dollar = (released, days, now) => figure('US', 'dollar', {dollar: dollarTable(released, days)}, {now});
  assert.deepEqual(await dollar('December 28, 2026', [['Dec. 21', '120.0000'], ['Dec. 22', '120.5000'], ['Dec. 23', '121.0000'], ['Dec. 24', '120.7000'], ['Dec. 25', 'ND']]),
    {at: '2026-12-24', value: 120.7, beforeAt: '2026-12-23', before: 121});
  // The table names no year. Its days of December, published in January, belong to the year before.
  const week = [['Dec. 28', '120.0000'], ['Dec. 29', '120.1000'], ['Dec. 30', '120.2000'], ['Dec. 31', '120.3000'], ['Jan. 1', 'ND']];
  assert.deepEqual(await dollar('January 4, 2027', week, Date.parse('2027-01-05T13:00:30Z')), {at: '2026-12-31', value: 120.3, beforeAt: '2026-12-30', before: 120.2});
  assert.deepEqual(await dollar('December 28, 2026', [['Dec. 21', 'ND'], ['Dec. 22', '120.5000']]), {at: '2026-12-22', value: 120.5}, 'one day alone has no change');
  for (const [released, days, reason] of [
    ['December 28, 2026', [['Dec. 24', '120.0000'], ['Dec. 25', '250.0000']], /^the figures of 2026-12-24 and 2026-12-25 do not fit together$/],
    ['December 14, 2026', [['Dec. 10', '120.0000'], ['Dec. 11', '120.5000']], /^the newest figure is from 2026-12-11$/], ['December 28, 2026', [['Dec. 25', 'ND']], /^no dated figure/], ['soon', week, /^no date in /],
  ]) await missing('US', 'dollar index', {dollar: dollarTable(released, days)}, reason);
  await missing('US', 'dollar index', {dollar: '<p>Moved</p>'}, /^no date in /);
});

test('the stress index: the newest day with a value, from the table as it was read before', async () => {
  const stress = days => figure('US', 'stress', {stress: stressTable(days)});
  assert.deepEqual(await stress([['2026-12-23', '-1.2'], ['2026-12-24', '0.35'], ['2026-12-25', '']]), {at: '2026-12-24', value: 0.35});
  assert.deepEqual(await stress([['2026-12-16', '-1.234'], ['2027-01-04', '9.9']]), {at: '2026-12-16', value: -1.234}, 'two weeks old is still shown, and a day to come is not');
  await missing('US', 'financial stress', {stress: stressTable([['2026-12-15', '-1.2']])}, /^the newest figure is from 2026-12-15$/);
  await missing('US', 'financial stress', {stress: stressTable([['2026-12-24', '-1.2']]).replace('OFR FSI', 'Credit')}, /^the table has other columns$/);
});

test('GDP: the page gives it twice, and only a figure that both agree on is used', async () => {
  const card = {title: 'GDP (Third Estimate), 3rd Quarter 2026', released: 'December 23, 2026', path: '/news/2026/gdp'}, words = (verb, rate) => 'Real gross domestic product (GDP) ' + verb + ' at an annual rate of ' + rate + ' percent in the third quarter.';
  const gdp = (tile, text, title = card.title) => ({gdp: beaCard({...card, title, tiles: [tile, ['Q2 2026', '+9.9%']], text})}), titled = stage => 'GDP (' + stage + ' Estimate), 3rd Quarter 2026', own = {page: 'https://www.bea.gov/news/2026/gdp'}, third = {at: '2026-Q3', estimate: 'third', ...own};
  assert.deepEqual(await figure('US', 'gdp', gdp(['Q3 2026 (3rd)', '+3.1%'], words('increased', '3.1'))), {...third, value: 3.1});
  // A fall, with either minus sign, and a text that gives no rate.
  for (const minus of ['-', '−', '–']) assert.deepEqual(await figure('US', 'gdp', gdp(['Q3 2026 (3rd)', minus + '0.6%'], words('decreased', '0.6'))), {...third, value: -0.6});
  assert.deepEqual(await figure('US', 'gdp', gdp(['Q3 2026 (3rd)', '0.0%'], 'Real GDP was unchanged.')), {...third, value: 0});
  // Which estimate it is stands in the title, and so does its quarter once more.
  for (const [title, estimate] of [[titled('Advance'), 'advance'], ['Gross Domestic Product, 3rd Quarter 2026 (Initial Estimate) and Corporate Profits', 'initial'], ['GDP, 3rd Quarter 2026', undefined]]) {
    assert.deepEqual(await figure('US', 'gdp', gdp(['Q3 2026', '+3.1%'], words('increased', '3.1'), title)), {at: '2026-Q3', value: 3.1, ...(estimate && {estimate}), ...own}, title);
  }
  // The tile's label has to be that of the title's estimate, whatever the words say of the rate.
  const LABELS = [['Adv', 'Advance'], ['Adv.', 'Advance'], ['Initial', 'Initial'], ['2nd', 'Second'], ['Updated', 'Updated'], ['3rd', 'Third']];
  for (const [label, stage] of LABELS) for (const [, title] of LABELS) for (const text of ['Real GDP increased in 2,131 counties.', words('increased', '3.1')]) {
    const page = gdp(['Q3 2026 (' + label + ')', '+3.1%'], text, titled(title));
    if (stage === title) assert.deepEqual(await figure('US', 'gdp', page), {at: '2026-Q3', value: 3.1, estimate: stage.toLowerCase(), ...own}, label);
    else await missing('US', 'GDP', page, /^its page does not show the figure of this estimate$/);
  }
  await missing('US', 'GDP', gdp(['Q3 2026 (2nd)', '+3.1%'], words('increased', '3.1'), 'GDP, 3rd Quarter 2026'), /^its page does not show the figure of this estimate$/);
  // Without a label that we know, the words prove it: by the same rate, and by the estimate that they name, if they name one.
  const closing = (estimate, end = ' released today.') => words('increased', '3.1').slice(0, -1) + ', according to the ' + estimate + ' estimate' + end;
  for (const tile of ['Q3 2026', 'Q3 2026 (Rev)']) {
    for (const text of [words('increased', '3.1'), closing('third')]) assert.deepEqual(await figure('US', 'gdp', gdp([tile, '+3.1%'], text)), {...third, value: 3.1}, tile + ' ' + text);
    for (const text of ['Real GDP increased.', '', closing('second'), closing('second', '.')]) await missing('US', 'GDP', gdp([tile, '+3.1%'], text), /^its page does not show the figure of this estimate$/);
  }
  // Without a link on the card the figure stands, and has no page of its own.
  assert.deepEqual(await figure('US', 'gdp', {gdp: beaCard({...card, path: '', tiles: [['Q3 2026 (3rd)', '+3.1%']], text: ''})}), {at: '2026-Q3', value: 3.1, estimate: 'third'});
  // A rate without its minus sign, or with one too many, is not the one that the words give, however these are set.
  for (const [rate, verb] of [['+3.1%', 'decreased'], ['3.1%', 'decreased'], ['-3.1%', 'increased']]) for (const set of [text => text, text => text.replace('annual rate', 'annual\n   rate'), text => text.replace('3.1 percent', '<b>3.1</b>&nbsp;percent')]) {
    await missing('US', 'GDP', gdp(['Q3 2026 (3rd)', rate], set(words(verb, '3.1'))), /^its page gives two different figures$/);
  }
  for (const [changes, reason] of [[gdp(['Q3 2026 (3rd)', '+3.1%'], words('increased', '3.4')), /^its page gives two different figures$/], [gdp(['2026', '+3.1%'], words('increased', '3.1')), /^its quarter could not be read$/],
    [gdp(['Q2 2026 (3rd)', '+3.1%'], words('increased', '3.1')), /^its page is about two different quarters$/], [gdp(['Q3 2025 (3rd)', '+3.1%'], ''), /^its page is about two different quarters$/],
    [gdp(['Q3 2026 (3rd)', '+3.1%'], '', 'GDP (Third Estimate), data tables'), /^its page is about two different quarters$/],
    [gdp(['Q3 2026 (3rd)', 'n.a.'], words('increased', '3.1')), /^no usable figure/], [{gdp: '<p>We are down for maintenance</p>'}, /^the page does not show its newest release$/]]) await missing('US', 'GDP', changes, reason);
});

// The index before seasonal adjustment, November 2026 back to July 2025, as the department's data service gave it on
// 30 December 2026. October 2025 is missing: nothing was published during that year's shutdown.
const CPI_INDEX = [336.040, 337.511, 336.940, 334.980, 333.918, 333.952, 335.123, 333.020, 330.213, 326.785, 325.252, 324.054, 324.122, null, 324.800, 323.976, 323.048, 322.561, 321.465, 320.795, 319.799, 319.082, 317.671];
const cpiFrom = start => Object.fromEntries(CPI_INDEX.map((value, i) => [new Date(Date.UTC(2026, 10 - i, 1)).toISOString().slice(0, 7), value ?? '-']).slice(start));
test('consumer prices: the change over twelve months, as the labour department states it', async () => {
  // The headline of each of its releases: the month, and the change before seasonal adjustment. In October 2026 there
  // was none, because October 2025 has no index: September's stands.
  for (const [start, at, value, latest] of [[0, '2026-11', 3.7], [1, '2026-09', 3.7, '2026-10'], [2, '2026-09', 3.7], [3, '2026-08', 3.4], [4, '2026-07', 3.4], [5, '2026-06', 3.5], [6, '2026-05', 4.2]]) {
    assert.deepEqual(await figure('US', 'cpi', {cpi: laborSeries('CUUR0000SA0', cpiFrom(start))}), {at, value, ...(latest && {latest})}, String(start));
  }
  for (const [answer, reason] of [[laborSeries('CUUR0000SA0', {'2026-11': 330, '2025-10': 320}), /^no month with the same month a year earlier$/], [laborSeries('CUUR0000SA0', {'2026-11': 330, '2025-11': 0}), /^no month/],
    [laborSeries('CUUR0000SA0', {'2026-13': 330, '2025-13': 320}), /^no month/],   // the average of a year stands under a thirteenth month
    [JSON.stringify({status: 'REQUEST_NOT_PROCESSED', message: ['daily threshold'], Results: {}}), /^the data service answered REQUEST_NOT_PROCESSED$/], ['<html>', /JSON/]]) await missing('US', 'consumer prices', {cpi: answer}, reason);
});

test('unemployment: the newest month that was surveyed', async () => {
  assert.deepEqual(await figure('US', 'unemployment', {unemployment: laborSeries('LNS14000000', {'2025-10': '-', '2025-09': 4.4, '2025-08': 4.3})}), {at: '2025-09', value: 4.4});
  for (const value of ['', '-', 440, 0]) await missing('US', 'unemployment', {unemployment: laborSeries('LNS14000000', {'2026-11': value})}, /^no usable figure/);
});

test('gold and oil: a month\'s average beside the month before, from our copy or from the website\'s', async () => {
  const oil = {at: '2026-11', value: 80.5, beforeAt: '2026-10', before: 82.25};
  const second = await read('US', {prices: url => (url.startsWith(COMMITTED) ? refused : pricesFile(RUN.US))});
  assert.deepEqual([second.data.figures.oil, second.data._health.missing, second.data._health.failed.map(({source}) => source)], [oil, [], ['Monthly prices', 'Monthly prices']]);
  assert.equal(second.asked.filter(url => url === SERVED + 'monthly-prices.json').length, 1, 'an answer is kept for the second figure');
  const file = changes => ({...pricesFile(RUN.US), prices: {gold: {at: '2026-11', value: 3500, beforeAt: '2026-10', before: 3600, ...changes}, oil}});
  // Two months old: the bank publishes early in a month, and a run on its first days still has the month before last.
  assert.equal((await figure('US', 'gold', {prices: file({at: '2026-10', beforeAt: '2026-09'})})).at, '2026-10');
  for (const [changes, reason] of [[{at: '2026-09', beforeAt: '2026-08'}, /^the newest average is from 2026-09$/], [{at: '2026-12', beforeAt: '2026-11'}, /^the newest average is from 2026-12$/], [{at: undefined}, /from undefined$/],
    [{beforeAt: '2026-09'}, /^the month before 2026-11 is missing$/], [{before: 1700}, /do not fit together$/], [{value: '3500 dollars'}, /^no usable figure/], [{value: null}, /^no usable figure/]]) await missing('US', 'gold', {prices: file(changes)}, reason);
  for (const edition of ['US', 'CN']) {
    const {data} = await read(edition, {prices: refused});
    assert.deepEqual(data._health.missing, edition === 'US' ? ['gold', 'oil'] : ['gold']);
  }
});

test('China\'s 10-year yield: the newest day of the ministry\'s table, across a long holiday too', async () => {
  const {data, asked} = await read('CN', {bond: bondTable([['2026-12-30', 1.7], ['2026-12-29', ''], ['2026-12-28', 1.63]])});
  assert.deepEqual(data.figures.bond, {at: '2026-12-30', value: 1.7}, 'after 17:30 in Beijing the table has the day itself');
  assert.equal(asked[0], ADDRESSES.CN.bond + 'startDate=2026-12-15&endDate=2026-12-30&gjqx=10&locale=cn_ZH&qxmc=1');
  assert.deepEqual(await figure('CN', 'bond', {bond: bondTable([['2026-12-29', ''], ['2026-12-28', 1.63]])}), {at: '2026-12-28', value: 1.63});
  assert.deepEqual(await figure('CN', 'bond', {bond: bondTable([['2026-12-16', 1.63]])}), {at: '2026-12-16', value: 1.63});
  for (const [answer, reason] of [[bondTable([['2026-12-15', 1.63]]), /^the newest figure is from 2026-12-15$/], [bondTable([['2026-12-31', 1.63], ['2026-12-29', 99]]), /^no dated figure/], ['{}', /^no dated figure/], ['<html>', /JSON/]]) {
    await missing('CN', 'government bond yield', {bond: answer}, reason);
  }
});

test('China\'s yearly figures: the newest year that has one', async () => {
  assert.deepEqual(await figure('CN', 'gdp', {gdp: yearlyRows([['2024', 5], ['2026', null], ['2025', -0.4]])}), {at: '2025', value: -0.4});
  for (const answer of [yearlyRows([['2025', null]]), yearlyRows([['2025', 400]]), JSON.stringify([{message: [{id: '120', value: 'Invalid value'}]}])]) await missing('CN', 'GDP', {gdp: answer}, /^no usable figure/);
  await missing('CN', 'unemployment', {unemployment: 'null'}, /^no usable figure/);
});

test('a brief without most of its figures is an outage, and one without some of them names each', async () => {
  const LABELS = {US: {treasury: 'Treasury yields', fedRange: 'Fed target range', stress: 'financial stress', dollar: 'dollar index', gdp: 'GDP', cpi: 'consumer prices', unemployment: 'unemployment'},
    CN: {bond: 'government bond yield', yuan: 'yuan', prices: 'gold', gdp: 'GDP', unemployment: 'unemployment'}};
  // Of nine figures six, and of eight five.
  for (const [edition, limit] of [['US', 6], ['CN', 5]]) {
    const names = Object.keys(LABELS[edition]);
    for (const count of [1, limit - 1, limit]) {
      const gone = names.slice(0, count), {data} = await read(edition, Object.fromEntries(gone.map(name => [name, refused])));
      assert.deepEqual([data._health.status, data._health.missing], [count === limit ? 'OUTAGE' : 'DEGRADED', gone.map(name => LABELS[edition][name])]);
    }
  }
  for (const [edition, count] of [['US', 9], ['CN', 8]]) {
    const now = RUN[edition], {data, logs} = await runFetch(edition, () => { throw refused; }, now);
    assert.deepEqual([data.figures, data._health.status, data._health.missing.length, data.officialReleases.status], [{}, 'OUTAGE', count, 'failed']);
    assert.ok(logs.some(line => line.startsWith('🔴 [MarketPulse][DATA-HEALTH] OUTAGE | missing: ')));
  }
});

test('a figure has one name: the fetch, the post and the page say the same is missing', async () => {
  const PLACES = {US: ['treasury', 'fedRange', 'stress', 'dollar', 'prices', 'gdp', 'cpi', 'unemployment'], CN: ['bond', 'yuan', 'prices', 'list', 'gdp', 'unemployment']}, seen = {US: new Set(), CN: new Set()};
  for (const [edition, places] of Object.entries(PLACES)) {
    for (const place of places) {
      const {data} = await read(edition, {[place]: place === 'list' ? [refused] : refused}), {message, payload} = writeBrief(edition, data, {now: new Date(RUN[edition]).toISOString()}), {missing: names} = data._health;
      assert.deepEqual([payload.health, message.includes('⚠️ <b>PARTIAL DATA</b> - not available for this brief: ' + names.join(', ') + '.\n')], [{status: 'DEGRADED', missing: names}, true], edition + ' ' + place);
      for (const name of names) seen[edition].add(name);
    }
  }
  assert.deepEqual([seen.US.size, seen.CN.size], [9, 8], 'every figure was missing once');
});

test('a broken connection is tried again, and an answer that refuses is not', async () => {
  const flaky = failures => {
    let left = failures;
    return () => {
      if (left-- > 0) throw new Error('connect ECONNREFUSED');
      return '<h4>none</h4>';
    };
  };
  // Two failures, then an answer: three requests alike, with a longer pause each time.
  const twice = await read('US', {fedRange: flaky(2)}), same = twice.requested.filter(({url}) => url === ADDRESSES.US.fedRange);
  assert.deepEqual([same.length, twice.delays], [3, [2000, 4000]]);
  assert.deepEqual(same[2], same[0]);
  assert.match(twice.data._health.failed[0].msg, /no rate change/, 'the third answer was read');
  const thrice = await read('US', {fedRange: flaky(3)});
  assert.deepEqual([thrice.asked.filter(url => url === ADDRESSES.US.fedRange).length, thrice.data._health.missing], [3, ['Fed target range']]);
  const once = await read('US', {fedRange: refused});
  assert.deepEqual([once.asked.filter(url => url === ADDRESSES.US.fedRange).length, once.delays], [1, []]);
});

test('a run short of time stops asking, and still hands over what it read', async () => {
  // n8n stops a step after 300 seconds, and then everything is lost.
  const withBudget = milliseconds => ({edit: code => code.replace('TIME_BUDGET_MS = 235000', 'TIME_BUDGET_MS = ' + milliseconds)});
  for (const edition of ['US', 'CN']) {
    const spent = await read(edition, {}, withBudget(0));
    assert.deepEqual([spent.asked, spent.data._health.status, spent.data.officialReleases.status], [[], 'OUTAGE', 'failed']);
    assert.ok(spent.logs.some(line => line.startsWith('🟠 [MarketPulse][TIME-BUDGET] exhausted')));
    assert.ok(spent.data._health.failed.every(({msg}) => /TIME_BUDGET_EXCEEDED|its figure is missing|none of the releases/.test(msg)));
  }
});
