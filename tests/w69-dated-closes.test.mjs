import test from 'node:test';
import assert from 'node:assert/strict';
import {MP_SESSIONS} from './helpers/sessions.mjs';

// W69 (2026-12-27): VIX, gold, oil and the dollar read "+0.00%" around a US holiday, because the change was measured from
// an undated close. The rule compares the closes of two dated US sessions. Since W80 the briefs show none of these daily
// prices, so it rests; the figures below are made up.
const at = iso => Date.parse(iso);
const bars = (...closes) => closes.map(([date, close]) => ({date, close}));
const closes = (iso, list) => ({...MP_SESSIONS.closes({bars: list, now: at(iso)})});
const PAIR = bars(['2026-12-22', 80], ['2026-12-23', 100]);

test('the rule reads the latest closed US session once its date has ended everywhere', () => {
  assert.equal(closes('2026-12-24T13:00:00Z', PAIR).change, '+25.00%');
  const early = closes('2026-12-23T22:00:00Z', PAIR);      // 17:00 in New York; Bitcoin's day has two hours left
  assert.deepEqual([early.ok, early.close, early.reason], [false, null, 'the 2026-12-23 day has not ended yet']);
  assert.equal(closes('2026-12-24T00:00:00Z', PAIR).ok, true);
});

test('only the two days count: weekend, holiday and live bars change nothing, two closes for one day stop it', () => {
  const extra = bars(['2026-12-24', 55], ['2026-12-24', 56], ['2026-12-20', null]);
  assert.equal(closes('2026-12-24T13:00:00Z', [...PAIR, ...extra]).change, '+25.00%');
  assert.equal(closes('2026-12-24T13:00:00Z', [...PAIR, ...bars(['2026-12-23', 101])]).reason, 'two different bars for 2026-12-23');
  // Thanksgiving: Cboe printed a VIX on 26 November; Friday is still measured from Wednesday, as the S&P 500 is.
  assert.equal(closes('2026-11-28T13:00:00Z', bars(['2026-11-25', 20], ['2026-11-26', 40], ['2026-11-27', 22])).change, '+10.00%');
});

test('VIX can more than double in a day; a broken close cannot pass', () => {
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 17.31], ['2026-12-23', 37.32])).change, '+115.60%');
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 0.0002], ['2026-12-23', 37.32])).reason, 'the 2026-12-22 close is implausible');
  assert.equal(closes('2026-12-24T13:00:00Z', bars(['2026-12-22', 80], ['2026-12-23', -37.63])).change, 'N/A');
});

test('the rule never throws, and a year without a holiday table gives no change', () => {
  for (const args of [undefined, {}, {bars: null, now: NaN}, {bars: [null, 3], now: at('2026-12-24T13:00:00Z')}]) {
    const result = MP_SESSIONS.closes(args);
    assert.equal(result.change, 'N/A'); assert.ok(result.reason);
  }
  assert.equal(closes('2028-01-06T13:00:00Z', PAIR).reason, 'no holiday table for the year of the run');
});
