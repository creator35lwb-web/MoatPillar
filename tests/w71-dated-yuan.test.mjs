import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {directionOf, plainWatchlist, plainZero} from '../docs/dashboard-state.mjs';
import {runFetchingNode} from './helpers/fetch-node.mjs';
import {ecbRates, epochAt} from './helpers/sessions.mjs';
import {FIXTURE_NOW, groundTruth, pipeline, runNode, validAnalysis} from './helpers/n8n.mjs';

// W71 and W80: yuan per dollar, calculated from the European Central Bank's dated reference rates. Until then the
// change came from Yahoo's undated previous close, and from 1 to 29 December 2026 the China brief named the wrong
// direction on 5 of 21 days.
// The bank's own rates, dollars and yuan per euro. Source: European Central Bank, read on 2026-12-30.
const RATES = [['2026-12-07', 1.0865, 7.2423], ['2026-12-08', 1.0846, 7.2381], ['2026-12-09', 1.088, 7.2617], ['2026-12-10', 1.0855, 7.2427],
  ['2026-12-11', 1.082, 7.2284], ['2026-12-14', 1.0754, 7.1966], ['2026-12-15', 1.0733, 7.1896], ['2026-12-16', 1.0704, 7.1843],
  ['2026-12-17', 1.0711, 7.1818], ['2026-12-18', 1.0704, 7.1757], ['2026-12-21', 1.0707, 7.1782], ['2026-12-22', 1.069, 7.1692],
  ['2026-12-23', 1.0678, 7.1575], ['2026-12-24', 1.0695, 7.1433], ['2026-12-28', 1.0677, 7.1355], ['2026-12-29', 1.0662, 7.1143]];
const SOURCE = ', calculated from European Central Bank rates';
const AT = 'Dec 24 to Dec 28' + SOURCE;
// What the bank's file holds in an afternoon: every working day before `day`.
const before = day => RATES.filter(([date]) => date < day);

// The China fetch at `hhmm` in Shanghai on `day`, with only the bank answering.
async function yuanOn(day, answer = ecbRates(before(day)), hhmm = '16:30') {
  const now = epochAt('CN', day, hhmm) * 1000;
  const {data, requested} = await runFetchingNode('Fetch All China Market Data', ({url}) => {
    if (url.includes('ecb.europa.eu')) return answer;
    throw new Error('not part of this test');
  }, undefined, now);
  return {data, requested, flag: (data._health.suspect || []).find(item => item.field === 'usdCnyChange')};
}
const line = ({data}) => [data.usdCny, data.usdCnyChange, data.usdCnyTime];
const NOTHING = ['N/A', 'N/A', 'N/A'];
// The italic note under the China brief's market table for a given change.
const noteFor = change => /<i>(Yuan [^<·]*) · [^<]*<\/i>/.exec(pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), usdCny: '6.683', usdCnyChange: change, usdCnyTime: AT}}).message)?.[1] ?? null;

test('December\'s briefs with the bank\'s rates: every line names its days', async () => {
  const cases = {
    '2026-12-10': ['6.674', '+0.0%', 'Dec 8 to Dec 9', 'steady'],       // the brief printed +0.10%, weaker
    '2026-12-11': ['6.672', '-0.0%', 'Dec 9 to Dec 10', 'steady'],      // -0.00%, stronger
    '2026-12-18': ['6.705', '-0.1%', 'Dec 16 to Dec 17', 'stronger'],   // +0.07%, weaker
    '2026-12-23': ['6.706', '+0.0%', 'Dec 21 to Dec 22', 'steady'],     // +0.12%, weaker
    '2026-12-25': ['6.679', '-0.4%', 'Dec 23 to Dec 24', 'stronger'],
    '2026-12-29': ['6.683', '+0.1%', 'Dec 24 to Dec 28', 'weaker'],     // +0.00%, weaker
  };
  for (const [day, [level, change, days, word]] of Object.entries(cases)) {
    const run = await yuanOn(day);
    assert.deepEqual(line(run), [level, change, days + SOURCE], day);
    assert.equal(noteFor(change), 'Yuan ' + word + ' against the dollar', day);
    assert.equal(run.flag, undefined, day);
  }
});

test('one request, to the bank and not to Yahoo, and the four rates on record', async () => {
  const {data, requested} = await yuanOn('2026-12-29');
  const asked = requested.map(({url}) => url);
  assert.deepEqual(asked.filter(url => url.includes('ecb.europa.eu')), ['https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml']);
  assert.ok(!asked.some(url => /CNY/.test(url)));
  assert.deepEqual(data.indexSessions.usdCny, {session: '2026-12-28', close: 6.683057, prevSession: '2026-12-24', prevClose: 6.679102, status: 'ok', reason: '',
    source: 'calculated from European Central Bank euro reference rates: 7.1355 and 1.0677, before 7.1433 and 1.0695'});
});

test('no printed direction can come from the bank\'s own rounding', async () => {
  // Each rate stands for anything within half of its last decimal. The four extremes keep the sign that was printed.
  const nudged = (rows, [u1, c1, u2, c2]) => rows.map(([date, usd, cny], i) => {
    const [u, c] = {[rows.length - 2]: [u1, c1], [rows.length - 1]: [u2, c2]}[i] || [0, 0];
    return [date, usd + u * 0.00005, cny + c * 0.00005];
  });
  for (let n = 2; n <= RATES.length; n++) {
    const rows = RATES.slice(0, n), day = new Date(Date.parse(rows.at(-1)[0]) + 86400000).toISOString().slice(0, 10);
    const printed = Math.sign(Number.parseFloat((await yuanOn(day, ecbRates(rows))).data.usdCnyChange));
    for (const extreme of [[1, -1, -1, 1], [-1, 1, 1, -1]]) {
      const move = Number.parseFloat((await yuanOn(day, ecbRates(nudged(rows, extreme)))).data.usdCnyChange);
      if (printed) assert.ok(Math.sign(move) !== -printed, day);
    }
  }
});

test('in the evening the bank\'s file holds the day itself, and the line follows the file', async () => {
  const rates = ecbRates(RATES);
  assert.deepEqual(line(await yuanOn('2026-12-29', rates, '23:30')), ['6.673', '-0.2%', 'Dec 28 to Dec 29' + SOURCE]);
  assert.deepEqual(line(await yuanOn('2026-12-28', rates, '23:30')), ['6.683', '+0.1%', AT], 'a rate dated after the run is not read');
});

test('across the turn of the year both dates are named', async () => {
  const run = await yuanOn('2027-01-05', ecbRates([['2026-12-31', 1.07, 7.1], ['2027-01-04', 1.07, 7.15]]));
  assert.deepEqual(line(run), ['6.682', '+0.7%', 'Dec 31 to Jan 4' + SOURCE]);
});

test('a rate that is missing or old is never replaced by another day', async () => {
  const one = await yuanOn('2026-12-29', ecbRates(RATES.slice(-2, -1)));
  assert.deepEqual(line(one), ['6.683', 'N/A', 'Dec 28' + SOURCE], 'the level stands with its day; only the change is withheld');
  assert.deepEqual(one.flag, {field: 'usdCnyChange', check: 'session', value: 'N/A', bound: 0, reason: 'no rate in the week before 2026-12-28'});
  const gap = await yuanOn('2026-12-29', ecbRates([...before('2026-12-19'), RATES.at(-2)]));
  assert.deepEqual(line(gap), ['6.683', 'N/A', 'Dec 28' + SOURCE]);
  for (const [rows, reason] of [[before('2026-12-19'), 'the newest rate is from 2026-12-18'], [[], 'no rates in the answer'],
    [[['2026-12-24', 1.0695, 7.1433], ['2026-12-28', 10.677, 7.1355]], 'the rates of 2026-12-24 and 2026-12-28 do not fit together']]) {
    const run = await yuanOn('2026-12-29', ecbRates(rows));
    assert.deepEqual(line(run), NOTHING, reason);
    assert.equal(run.flag.reason, reason);
    assert.ok(run.data._health.missing.includes('USD/CNY'), 'the brief names what is missing');
  }
  assert.deepEqual(line(await yuanOn('2026-12-25', ecbRates(before('2026-12-19')))), ['6.704', '-0.0%', 'Dec 17 to Dec 18' + SOURCE], 'seven days old is still shown, with its date');
});

test('a day without one of the two currencies is no day', async () => {
  const file = ecbRates(before('2026-12-29'));
  assert.deepEqual(line(await yuanOn('2026-12-29', file.replace('currency="CNY" rate="7.1355"', 'currency="CNY" rate="N/A"'))),
    ['6.679', '-0.4%', 'Dec 23 to Dec 24' + SOURCE]);
});

test('an answer that is no list of rates leaves the line out, and the brief names it as missing', async () => {
  for (const answer of ['<html>Too many requests</html>', {error: 'not found'}, null, '']) {
    const {data} = await yuanOn('2026-12-29', answer);
    assert.deepEqual([data.usdCny, data.usdCnyChange, data.usdCnyTime], NOTHING);
    assert.ok(data._health.missing.includes('USD/CNY'));
  }
  const refused = await runFetchingNode('Fetch All China Market Data', () => { throw new Error('403'); }, undefined, epochAt('CN', '2026-12-29', '16:30') * 1000);
  assert.ok(refused.data._health.failed.some(({source}) => source === 'USD/CNY'));
});

test('the word follows the change the table prints, and a change that rounds to zero is steady', () => {
  const words = {'+0.01%': 'weaker', '-0.01%': 'stronger', '+0.00%': 'steady', '-0.00%': 'steady', '+1.20%': 'weaker', '-1.20%': 'stronger'};
  for (const [change, word] of Object.entries(words)) assert.equal(noteFor(change), 'Yuan ' + word + ' against the dollar', change);
  assert.equal(noteFor('N/A'), null, 'no change, no word');
});

// What a reader sees for one change: the table's line and the note under it in the post, and the page's row.
const flagged = {field: 'usdCnyChange', check: 'session', value: 'N/A', bound: 0, reason: 'no rate in the week before 2026-12-28'};
function yuanShown(change, time = AT) {
  const base = groundTruth('CN');
  const data = {...base, usdCny: '6.683', usdCnyChange: change, usdCnyTime: time, _health: {...base._health, suspect: change === 'N/A' ? [flagged] : []}};
  const {message, payload} = pipeline('CN', validAnalysis('CN'), {data});
  assert.deepEqual(validateDashboardData(payload, {edition: 'CN', now: Date.parse(FIXTURE_NOW)}).errors, []);
  const [, cell, note] = /\nUSD\/CNY +6\.683 +([^\n]*)<\/pre>(?:\n<i>([^<]*)<\/i>)?/.exec(message);
  return {cell, note, row: payload.screener.find(item => item.factKey === 'usdCnyChange'), fact: payload.facts.usdCnyChange};
}
// The page's own row and trend tile, run from docs/app.js with minimal elements.
const app = readFileSync('docs/app.js', 'utf8').replaceAll('\r\n', '\n');
const pageFunction = name => new RegExp(String.raw`\n {2}function ${name}\([\s\S]*?\n {2}\}\n`).exec(app)[0];
const page = vm.runInNewContext(['el', 'row', 'showTrend'].map(pageFunction).join('') + '({row, showTrend})', {directionOf, plainZero,
  document: {createElement: () => ({children: [], dataset: {}, appendChild(child) { this.children.push(child); }})}});
function pageRow({label, value, change, period, factKey}) {
  const [name, level, move] = page.row(label, value, {change, period, keys: [factKey]}).children;
  return {move: move.textContent, look: move.className.trim(), level: level.textContent, time: name.children[0]?.textContent};
}

test('a change that rounds to zero has no arrow, no sign and no colour, in the post and on the page', () => {
  for (const [change, cell, word, move, look] of [
    ['+0.00%', '• 0.00%', 'steady', '0.00%', 'change'], ['-0.00%', '• 0.00%', 'steady', '0.00%', 'change'],
    ['+0.01%', '▲ +0.01%', 'weaker', '+0.01%', 'change up'], ['-0.01%', '▼ -0.01%', 'stronger', '-0.01%', 'change down'],
  ]) {
    const shown = yuanShown(change);
    assert.deepEqual([shown.cell, shown.note], [cell, 'Yuan ' + word + ' against the dollar · ' + AT], change);
    assert.deepEqual(pageRow(shown.row), {move, look, level: '6.683', time: AT}, change);
    assert.deepEqual([shown.fact, shown.row.change], [change, change], 'the published data keep the change as fetched');
  }
});

test('without a change the level keeps its day, and no word is given', () => {
  const day = 'Dec 28' + SOURCE, shown = yuanShown('N/A', day);
  assert.deepEqual([shown.cell, shown.note], ['N/A', 'USD/CNY on ' + day]);
  assert.deepEqual(pageRow(shown.row), {move: 'N/A', look: 'change', level: '6.683', time: day});
});

test('the AI reads the days with the rate, and a claim that cites the yuan shows them', () => {
  const template = JSON.parse(readFileSync('scripts/workflow-template.json', 'utf8'));
  const prompts = template.nodes.filter(({parameters}) => /json\.usdCny /.test(parameters.text || ''));
  assert.deepEqual(prompts.map(({name}) => name).sort(), ['China Market LLM Chain', 'Groq Analyst1']);
  for (const {name, parameters} of prompts) assert.match(parameters.text, /\n- USD\/CNY \(\{\{ [^}]*json\.usdCnyTime \}\}\): \{\{ [^}]*json\.usdCny \}\} \(/, name);
  const claim = {claim: 'The yuan weakened slightly against the dollar.', basedOn: ['usdCnyChange', 'usdCny'], direction: 'neutral'};
  const {message} = pipeline('CN', {...validAnalysis('CN'), claims: [claim]}, {data: {...groundTruth('CN'), usdCny: '6.683', usdCnyChange: '+0.1%', usdCnyTime: AT}});
  assert.ok(message.includes('evidence: USD/CNY change +0.1% (' + AT + '); USD/CNY 6.683 (' + AT + ')'), message);
});

test('the bank is credited when its rate is in the brief, and only then', () => {
  const credits = data => /📎 [^\n]*/.exec(pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), ...data}}).message)[0];
  assert.match(credits({usdCny: '6.683', usdCnyChange: '+0.1%', usdCnyTime: AT}), /European Central Bank/);
  assert.doesNotMatch(credits({usdCny: 'N/A', usdCnyChange: 'N/A'}), /European Central Bank/);
  // The yuan alone credits nobody else: here nothing in the brief came from Yahoo.
  const fromYahoo = ['csi300', 'sseComposite', 'szseComponent', 'hangSeng', 'gold'].flatMap(key => [[key, 'N/A'], [key + 'Change', 'N/A']]);
  assert.doesNotMatch(credits({...Object.fromEntries(fromYahoo), stockDetails: [], usdCny: '6.683', usdCnyChange: '+0.1%', usdCnyTime: AT}), /Yahoo/);
});

test('an old run\'s yuan, from Yahoo and without the bank\'s days, is left out on both surfaces, and the bank is not credited (W83)', () => {
  for (const time of [undefined, '', 'N/A', '16:00 in Shanghai, Dec 28']) {
    const {message, payload} = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), usdCny: '6.6713', usdCnyChange: '-0.15%', usdCnyTime: time}});
    assert.doesNotMatch(message + JSON.stringify(payload), /6\.6713|-0\.15%|European Central Bank|Yuan |16:00/, String(time));
    assert.deepEqual(validateDashboardData(payload, {edition: 'CN', now: Date.parse(FIXTURE_NOW)}).errors, []);
    // A commentary that rests on it is withheld, as for any reading the brief does not have.
    const claim = {claim: 'The yuan strengthened against the dollar.', basedOn: ['usdCnyChange'], direction: 'neutral'};
    const citing = pipeline('CN', {...validAnalysis('CN'), claims: [claim]}, {data: {...groundTruth('CN'), usdCny: '6.6713', usdCnyChange: '-0.15%', usdCnyTime: time}});
    assert.deepEqual(citing.payload.verification.reasonCodes, ['FACT_UNAVAILABLE'], String(time));
  }
});

// Every figure of the brief that can round to zero, not only the yuan's.
const SIGNED_ZERO = /[+-]0(?:\.0+)?%/;
test('no zero in either edition carries a sign or an arrow', () => {
  const moves = {US: ['sp500', 'dowJones', 'vix', 'gold', 'oil', 'dxy', 'btc'], CN: ['csi300', 'sseComposite', 'szseComponent', 'hangSeng', 'gold', 'usdCny']};
  const others = {US: {sp500VsMa200: '-0.0%', yieldCurve: '+0.00%', fearGreedValue: 50, fearGreedChange1d: '+0', fearGreedChange1w: '+0'}, CN: {csi300VsMa200: '+0.0%', cpiValue: '+0.0%', usdCnyTime: AT}};
  for (const edition of ['US', 'CN']) {
    for (const zero of ['+0.00%', '-0.00%']) {
      const data = {...groundTruth(edition), ...others[edition], ...Object.fromEntries(moves[edition].flatMap(key => [[key, '100.00'], [key + 'Change', zero]])),
        stockDetails: [{name: 'CATL', symbol: '300750.SZ', price: '¥206.40', change: zero}], catlChange: zero};
      const claim = {claim: 'Prices were little changed.', basedOn: [edition === 'CN' ? 'csi300Change' : 'sp500Change', 'catlChange'], direction: 'neutral'};
      const {message} = pipeline(edition, {...validAnalysis(edition), claims: [claim]}, {data});
      assert.doesNotMatch(message, SIGNED_ZERO, edition + ' ' + zero);
      assert.equal(message.match(/• 0\.00%/g).length, moves[edition].length + 1, 'every table line has the neutral mark');
      assert.match(message, /evidence: [^<]* change 0\.00%; CATL change 0\.00%/, 'the evidence reads as the table does');
    }
  }
});

test('the watchlist as one text follows it too, line by line', () => {
  const lines = '▼ CATL (300750.SZ): ¥206.40 (-0.00%)\n▲ BYD (002594.SZ): ¥97.10 (+0.10%)\n▲ Alibaba (9988.HK): HK$128.40 (+0.00%)\n▼ Moutai (600519.SS): ¥1,310.00 (-0.40%)';
  const {message} = pipeline('CN', validAnalysis('CN'), {data: {...groundTruth('CN'), stockDetails: [], watchlistSummary: lines}});
  assert.ok(message.includes('<pre>• CATL (300750.SZ): ¥206.40 (0.00%)\n▲ BYD (002594.SZ): ¥97.10 (+0.10%)\n• Alibaba (9988.HK): HK$128.40 (0.00%)\n▼ Moutai (600519.SS): ¥1,310.00 (-0.40%)</pre>'), message);
});

test('the shortest form of the post follows the same rule', () => {
  const data = {...groundTruth('CN'), csi300Change: '-0.00%', goldChange: '+0.00%', watchlistSummary: 'x'.repeat(4000), stockDetails: []};
  const {message} = runNode('compose-telegram-message1', [{json: data}])[0].json;
  assert.match(message, /Digest shortened/);
  assert.match(message, /CSI 300: <code>4702\.03<\/code> \(0\.00%\)\nGold: <code>\$2000<\/code> \(0\.00%\)/);
});

test('the page: the trend tile and the watchlist treat a zero alike', () => {
  const tile = distance => {
    const value = {classList: {add(name) { value.look = name; }}, look: ''};
    page.showTrend({querySelector: () => value}, distance);
    return [value.textContent, value.look];
  };
  assert.deepEqual(['+4.0%', '-9.9%', '+0.0%', '-0.0%'].map(tile), [['+4.0%', 'is-up'], ['-9.9%', 'is-down'], ['0.0%', ''], ['0.0%', '']]);
  // 25 December 2026: the page showed CATL with a falling arrow beside -0.00%.
  assert.equal(plainWatchlist('▼ CATL (300750.SZ): ¥206.40 (-0.00%)\n▲ BYD (002594.SZ): ¥97.10 (+0.10%)\n▼ Moutai (600519.SS): ¥1,310.00 (-0.40%)'),
    '• CATL (300750.SZ): ¥206.40 (0.00%)\n▲ BYD (002594.SZ): ¥97.10 (+0.10%)\n▼ Moutai (600519.SS): ¥1,310.00 (-0.40%)');
  assert.equal(plainWatchlist('  GOOGL: $354.30 (+0.00%)\n  BABA: $128.41 (+10.00%)'), '  GOOGL: $354.30 (0.00%)\n  BABA: $128.41 (+10.00%)');
  assert.deepEqual(['+0.05%', '-10.00%', '6.683', '+0.0', undefined, null].map(plainZero), ['+0.05%', '-10.00%', '6.683', '0.0', '', '']);
});
