import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {directionOf, plainWatchlist, plainZero} from '../docs/dashboard-state.mjs';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {ADDRESSES, ecbRates, publishers, refused} from './helpers/publishers.mjs';

// W71 and W80: yuan per dollar, calculated from the European Central Bank's dated reference rates. Until then the
// change came from Yahoo's undated previous close, and from 1 to 29 December 2026 the China brief named the wrong
// direction on 5 of 21 days.
// The bank's own rates, dollars and yuan per euro. Source: European Central Bank, read on 2026-12-30.
const RATES = [['2026-12-07', 1.0865, 7.2423], ['2026-12-08', 1.0846, 7.2381], ['2026-12-09', 1.088, 7.2617], ['2026-12-10', 1.0855, 7.2427],
  ['2026-12-11', 1.082, 7.2284], ['2026-12-14', 1.0754, 7.1966], ['2026-12-15', 1.0733, 7.1896], ['2026-12-16', 1.0704, 7.1843],
  ['2026-12-17', 1.0711, 7.1818], ['2026-12-18', 1.0704, 7.1757], ['2026-12-21', 1.0707, 7.1782], ['2026-12-22', 1.069, 7.1692],
  ['2026-12-23', 1.0678, 7.1575], ['2026-12-24', 1.0695, 7.1433], ['2026-12-28', 1.0677, 7.1355], ['2026-12-29', 1.0662, 7.1143]];
const SOURCE = 'a cross-rate that we calculate from the European Central Bank\'s euro rates';
// What the bank's file holds in an afternoon: every working day before `day`.
const before = day => RATES.filter(([date]) => date < day);

// The China brief at `hhmm` in Shanghai on `day`, with every other source answering: the yuan's figure, its row, and the post.
async function yuanOn(day, answer = ecbRates(before(day)), hhmm = '16:30') {
  const now = Date.parse(day + 'T' + hhmm + ':30+08:00'), {data, asked} = await runFetch('CN', publishers('CN', now, {yuan: answer}), now);
  const {message, payload} = writeBrief('CN', data, {now: new Date(now).toISOString()});
  return {data, asked, message, payload, row: payload.sections.find(({id}) => id === 'markets').rows.find(({label}) => label === 'Yuan per US dollar')};
}
const line = ({row}) => row && [row.value, row.change, row.text ?? row.note];

test('December\'s briefs with the bank\'s rates: every line names its days, and the word follows the change', async () => {
  const cases = {
    '2026-12-10': ['6.674', '0.0%', 'Yuan steady against the dollar · Dec 8 to Dec 9'],       // the brief printed +0.10%, weaker
    '2026-12-11': ['6.672', '0.0%', 'Yuan steady against the dollar · Dec 9 to Dec 10'],      // -0.00%, stronger
    '2026-12-18': ['6.705', '-0.1%', 'Yuan stronger against the dollar · Dec 16 to Dec 17'],  // +0.07%, weaker
    '2026-12-23': ['6.706', '0.0%', 'Yuan steady against the dollar · Dec 21 to Dec 22'],     // +0.12%, weaker
    '2026-12-25': ['6.679', '-0.4%', 'Yuan stronger against the dollar · Dec 23 to Dec 24'],
    '2026-12-29': ['6.683', '+0.1%', 'Yuan weaker against the dollar · Dec 24 to Dec 28'],    // +0.00%, weaker
  };
  for (const [day, [level, change, words]] of Object.entries(cases)) {
    const run = await yuanOn(day), arrow = {'+': '▲ ', '-': '▼ '}[change[0]] ?? '• ';
    assert.deepEqual(line(run), [level, change, words + ' · ' + SOURCE], day);
    assert.ok(run.message.includes('\nYuan per US dollar <code>' + level + '</code> ' + arrow + change + '\n<i>' + words + ' · ' + SOURCE + '</i>\n'), run.message);
  }
});

test('one request, to the bank and not to Yahoo', async () => {
  const {asked, data} = await yuanOn('2026-12-29');
  assert.deepEqual(asked.filter(url => /ecb|yahoo|CNY/.test(url)), [ADDRESSES.CN.yuan]);
  assert.deepEqual(data.figures.yuan, {at: '2026-12-28', value: 6.683057, beforeAt: '2026-12-24', before: 6.679102});
});

test('no printed direction can come from the bank\'s own rounding', async () => {
  // Each rate stands for anything within half of its last decimal. The four extremes keep the sign that was printed.
  const nudged = (rows, [u1, c1, u2, c2]) => rows.map(([date, usd, cny], i) => {
    const [u, c] = {[rows.length - 2]: [u1, c1], [rows.length - 1]: [u2, c2]}[i] || [0, 0];
    return [date, usd + u * 0.00005, cny + c * 0.00005];
  });
  for (let n = 2; n <= RATES.length; n++) {
    const rows = RATES.slice(0, n), day = new Date(Date.parse(rows.at(-1)[0]) + 86400000).toISOString().slice(0, 10);
    const printed = Math.sign(Number.parseFloat((await yuanOn(day, ecbRates(rows))).row.change));
    for (const extreme of [[1, -1, -1, 1], [-1, 1, 1, -1]]) {
      const move = Number.parseFloat((await yuanOn(day, ecbRates(nudged(rows, extreme)))).row.change);
      if (printed) assert.ok(Math.sign(move) !== -printed, day);
    }
  }
});

test('in the evening the bank\'s file holds the day itself, and the line follows the file', async () => {
  const rates = ecbRates(RATES);
  assert.deepEqual(line(await yuanOn('2026-12-29', rates, '23:30')), ['6.673', '-0.2%', 'Yuan stronger against the dollar · Dec 28 to Dec 29 · ' + SOURCE]);
  assert.deepEqual(line(await yuanOn('2026-12-28', rates, '23:30')), ['6.683', '+0.1%', 'Yuan weaker against the dollar · Dec 24 to Dec 28 · ' + SOURCE], 'a rate dated after the run is not read');
});

test('across the turn of the year both dates are named', async () => {
  const run = await yuanOn('2027-01-05', ecbRates([['2026-12-31', 1.07, 7.1], ['2027-01-04', 1.07, 7.15]]));
  assert.deepEqual(line(run), ['6.682', '+0.7%', 'Yuan weaker against the dollar · Dec 31 to Jan 4 · ' + SOURCE]);
});

test('a rate that is missing or old is never replaced by another day', async () => {
  // Without a rate in the week before, the level stands with its day. Only the change is left out. So does the day
  // before a rate that is none: 0.67 yuan for a dollar.
  for (const [rows, level, day] of [[RATES.slice(-2, -1), '6.683', 'Dec 28'], [[...before('2026-12-19'), RATES.at(-2)], '6.683', 'Dec 28'],
    [[['2026-12-24', 1.0695, 7.1433], ['2026-12-28', 10.677, 7.1355]], '6.679', 'Dec 24']]) {
    const run = await yuanOn('2026-12-29', ecbRates(rows));
    assert.deepEqual([line(run), run.data._health.missing], [[level, undefined, day + ', ' + SOURCE], []]);
    assert.ok(run.message.includes('\nYuan per US dollar <code>' + level + '</code> <i>(' + day + ', ' + SOURCE + ')</i>\n'));
  }
  for (const [rows, reason] of [[before('2026-12-19'), 'the newest figure is from 2026-12-18'], [[], 'no dated figure in the answer'],
    [[['2026-12-24', 1.0695, 7.1433], ['2026-12-28', 1.0677, 71.355]], 'the figures of 2026-12-24 and 2026-12-28 do not fit together']]) {
    const {data, row, message} = await yuanOn('2026-12-29', ecbRates(rows));
    assert.deepEqual([row, data._health.missing, data._health.failed[0].msg], [undefined, ['yuan'], reason]);
    assert.match(message, /PARTIAL DATA<\/b> - not available for this brief: yuan\./, 'the brief names what is missing');
  }
  assert.deepEqual(line(await yuanOn('2026-12-25', ecbRates(before('2026-12-19')))), ['6.704', '0.0%', 'Yuan steady against the dollar · Dec 17 to Dec 18 · ' + SOURCE], 'seven days old is still shown, with its date');
});

test('a day without one of the two currencies is no day', async () => {
  const file = ecbRates(before('2026-12-29'));
  assert.deepEqual(line(await yuanOn('2026-12-29', file.replace('currency="CNY" rate="7.1355"', 'currency="CNY" rate="N/A"'))),
    ['6.679', '-0.4%', 'Yuan stronger against the dollar · Dec 23 to Dec 24 · ' + SOURCE]);
});

test('an answer that is no list of rates leaves the line out, and the bank is credited only for a rate that is shown', async () => {
  const credited = ({message, payload}) => [/📎 [^\n]*European Central Bank/.test(message), payload.credits.some(({name}) => name === 'European Central Bank')];
  assert.deepEqual(credited(await yuanOn('2026-12-29')), [true, true]);
  for (const answer of ['<html>Too many requests</html>', {error: 'not found'}, 'null', '', refused]) {
    const run = await yuanOn('2026-12-29', answer);
    assert.deepEqual([run.row, run.data._health.missing, credited(run)], [undefined, ['yuan'], [false, false]]);
    assert.doesNotMatch(run.message, /Yuan /);
  }
});

// A page of the briefs until W80, run from docs/app.js with minimal elements. Its table keeps the rule of W71: a change
// that rounds to zero has no arrow, no sign and no colour.
const app = readFileSync('docs/app.js', 'utf8').replaceAll('\r\n', '\n');
const pageFunction = name => new RegExp(String.raw`\n {2}function ${name}\([\s\S]*?\n {2}\}\n`).exec(app)[0];
const page = vm.runInNewContext(['el', 'row', 'showTrend'].map(pageFunction).join('') + '({row, showTrend})', {directionOf, plainZero,
  document: {createElement: () => ({children: [], dataset: {}, appendChild(child) { this.children.push(child); }})}});

test('the page: a zero in a table, in the trend tile and in the watchlist has no direction', () => {
  for (const [change, move, look] of [['+0.00%', '0.00%', 'change'], ['-0.00%', '0.00%', 'change'], ['+0.01%', '+0.01%', 'change up'], ['-0.01%', '-0.01%', 'change down'], ['N/A', 'N/A', 'change']]) {
    const [, level, cell] = page.row('USD/CNY', '6.683', {change, period: 'Dec 24 to Dec 28, ' + SOURCE}).children;
    assert.deepEqual([level.textContent, cell.textContent, cell.className.trim()], ['6.683', move, look], change);
  }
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
