import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import L from '../src/n8n/long-term-reading.js';
import policy from '../src/n8n/analysis-policy.js';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {runNode, groundTruth, pipeline, publishedSourceFixture} from './helpers/n8n.mjs';

// The China edition of 2026-10-14, read from the official sources that afternoon (W32).
const OCT14 = {csi300PE:'13.10', csi300PEDate:'2026-10-13', cgb10Y:'1.65%', cgb10YDate:'2026-10-14', lpr1Y:'3.00%', lpr5Y:'3.50%', lprDate:'2026-09-20',
  csi300VsMa200:'-9.9%', maSignal:'Death Cross', csi300Turnover:'368', ppiValue:'+5.0%', ppiMonth:'Sep 2026', pmiValue:'50.1', pmiMonth:'Sep 2026',
  cpiValue:'+0.9%', cpiYear:'Sep 2026'};
const at = iso => new Date(iso);
const sessionAt = iso => Date.parse(iso) / 1000;

test('China bands (ltr.cn.v1) at every boundary, and the nominal gap labels', () => {
  const bands = L.MEASURES_CN.csi300PE.bands;
  assert.deepEqual([11.19, 11.2, 13.39, 13.4, 14.49, 14.5, 16.19, 16.2].map(v => L.levelFor(v, bands)), [1, 2, 2, 3, 3, 4, 4, 5]);
  assert.deepEqual([-0.1, 0, 3.69, 3.7, 6.09, 6.1].map(L.gapLabelCN), ['Bonds pay more', 'Thin', 'Thin', 'Moderate', 'Moderate', 'Wide']);
  assert.equal(L.versionFor('CN'), 'ltr.cn.v1'); assert.deepEqual(L.measureKeysFor('CN'), ['csi300PE']);
});

test('the 2026-10-14 China reading: Fair, a moderate nominal gap, the trend and the policy rates', () => {
  const state = {};
  const {reading, flags} = L.computeCN(OCT14, state, at('2026-10-14T08:30:00Z'), sessionAt('2026-10-14T07:00:00Z'));
  assert.deepEqual(flags, []);
  assert.equal(reading.version, 'ltr.cn.v1'); assert.equal(reading.status, 'first');
  assert.deepEqual(reading.valuation, {lo: 2, hi: 2, label: 'Fair', topBand: false});
  assert.equal(reading.marginOfSafety, 'Moderate');
  assert.deepEqual(reading.measures.csi300PE, {label: 'CSI 300 P/E', value: '13.10', level: 2, levelLabel: 'Fair', asOf: '2026-10-13'});
  assert.deepEqual(reading.stocksVsBonds, {basis: 'nominal', earningsYield: 7.6, bondYield10Y: 1.65, gap: 6, label: 'Moderate'});
  assert.deepEqual(reading.trend, {value: '-9.9%', above: false});
  assert.deepEqual(reading.rates, {lpr1Y: '3.00%', lpr5Y: '3.50%', cgb10Y: '1.65%', asOf: '2026-09-20'});
  assert.equal(reading.mood, null);
  assert.deepEqual(reading.changes.map(c => c.kind), ['valuation', 'valuation', 'bonds']);
  const [down, up, bonds] = reading.changes;
  assert.equal(down.target, 'Cheap'); assert.deepEqual([down.conditions[0].threshold, down.conditions[0].movePct, down.conditions[0].met], [11.2, 15, false]);
  assert.equal(up.target, 'Slightly expensive'); assert.deepEqual([up.conditions[0].threshold, up.conditions[0].movePct], [13.4, 2]);
  assert.deepEqual(bonds.boundaries.map(b => [b.label, b.at]), [['Wide', 6.1], ['Thin', 3.7]]);
  assert.match(L.promptSummaryCN(reading), /^Valuation: Fair \(CSI 300 trailing P\/E 13\.10, as of 2026-10-13, judged against its own history since 2011, never against US levels\)\. Stocks vs bonds, nominal: Moderate \(earnings yield 7\.6% vs ten-year government bond 1\.65%\)\. Margin of safety on offer: Moderate\. Trend: CSI 300 below its 200-day average \(-9\.9%\)\. Policy rates: LPR one-year 3\.00%, five-year 3\.50% \(fixing of 2026-09-20\)\.$/);
  assert.equal(state.mpLongTerm, undefined); assert.equal(state.confirmed.key, '2-2'); assert.equal(state.v, 'ltr.cn.v1');
});

test('a new China level shows only after three distinct sessions; implausible inputs are flagged, never shown', () => {
  const state = {};
  L.computeCN(OCT14, state, at('2026-10-14T08:30:00Z'), sessionAt('2026-10-14T07:00:00Z'));
  const higher = {...OCT14, csi300PE: '13.60'};
  const d1 = L.computeCN(higher, state, at('2026-10-15T08:30:00Z'), sessionAt('2026-10-15T07:00:00Z')).reading;
  assert.equal(d1.status, 'pending'); assert.equal(d1.valuation.label, 'Fair'); assert.deepEqual(d1.pending, {label: 'Slightly expensive', count: 1, of: 3});
  const rerun = L.computeCN(higher, state, at('2026-10-15T09:00:00Z'), sessionAt('2026-10-15T07:00:00Z')).reading;
  assert.equal(rerun.pending.count, 1, 'a rerun of the same session does not count');
  L.computeCN(higher, state, at('2026-10-16T08:30:00Z'), sessionAt('2026-10-16T07:00:00Z'));
  const d3 = L.computeCN(higher, state, at('2026-10-19T08:30:00Z'), sessionAt('2026-10-19T07:00:00Z')).reading;
  assert.equal(d3.status, 'changed'); assert.equal(d3.valuation.label, 'Slightly expensive'); assert.equal(d3.marginOfSafety, 'Narrow');
  const bad = L.computeCN({...OCT14, csi300PE: '120', cgb10Y: '55%'}, {}, at('2026-10-14T08:30:00Z'), sessionAt('2026-10-14T07:00:00Z'));
  assert.deepEqual(bad.flags.map(f => [f.field, f.check]), [['csi300PE', 'range'], ['cgb10Y', 'range']]);
  assert.equal(bad.reading.valuation, null); assert.equal(bad.reading.status, 'unavailable'); assert.equal(bad.reading.stocksVsBonds, null);
  const jump = L.computeCN({...OCT14, csi300PE: '15.00'}, state, at('2026-10-20T08:30:00Z'), sessionAt('2026-10-20T07:00:00Z'));
  assert.deepEqual(jump.flags.map(f => f.check), ['jump']); assert.equal(jump.reading.status, 'held');
});

test('combine computes the China reading before the analyst, with its state under mpLongTerm.CN', () => {
  const state = {};
  const cn = runNode('combine-all-data1', [{json: {...groundTruth('CN'), ...OCT14}}], {state})[0].json;
  assert.equal(cn.longTermReading.version, 'ltr.cn.v1'); assert.equal(cn.longTermReading.valuation.label, 'Fair');
  assert.match(cn.longTermSummary, /^Valuation: Fair/);
  assert.equal(state.mpLongTerm.CN.confirmed.key, '2-2'); assert.equal(state.mpLongTerm.US, undefined);
  const flagged = runNode('combine-all-data1', [{json: {...groundTruth('CN'), ...OCT14, csi300PE: '120'}}], {state: {}})[0].json;
  assert.ok(flagged._health.suspect.some(f => f.field === 'csi300PE' && f.check === 'range'));
});

test('editorial rule: a China claim resting only on the P/E must be neutral', () => {
  const claim = direction => ({sentiment: 'Cautiously Bearish', confidence: 'Medium', interpretation: 'Prices sit in the middle of their own history.', wisdom: 'Price is what you pay.',
    claims: [{claim: 'The index trades at a middling multiple against its own past.', basedOn: ['csi300PE'], direction}]});
  assert.deepEqual(policy.applyEditorialRules(claim('supports_bearish')).reasonCodes, ['LONG_TERM_DIRECTION']);
  assert.equal(policy.applyEditorialRules(claim('neutral')).ok, true);
  assert.ok(policy.factKeysFor('CN').includes('csi300PE') && policy.factKeysFor('CN').includes('cgb10Y') && policy.factKeysFor('CN').includes('pmiValue'));
});

test('pipeline: the China digest and dashboard carry the reading, the new rows and the sources, within budget', () => {
  const fixture = publishedSourceFixture('CN');
  const data = {...fixture.data, ...OCT14, stockDetails: ['Moutai', 'CATL', 'BYD', 'Alibaba', 'Tencent'].map(n => ({name: n, symbol: n, price: '¥1,286.00', change: '-3.11%'}))};
  const combined = runNode('combine-all-data1', [{json: data}], {state: {}})[0].json;
  const analysis = {sentiment: 'Cautiously Bearish', confidence: 'Medium',
    claims: [{claim: 'Mainland benchmarks fell across the board.', basedOn: ['csi300Change', 'sseCompositeChange', 'szseComponentChange'], direction: 'supports_bearish'},
      {claim: 'The index sits below its long-run trend line.', basedOn: ['csi300VsMa200', 'maSignal'], direction: 'supports_bearish'},
      {claim: 'Factory-gate prices are rising while consumer inflation stays mild.', basedOn: ['ppiValue', 'cpiValue'], direction: 'neutral'},
      {claim: 'The valuation sits in the middle of its own history.', basedOn: ['csi300PE'], direction: 'neutral'}],
    interpretation: 'Prices weakened while the policy rates held and factory-gate inflation climbed. The read moved to cautious from the prior session.',
    wisdom: 'Judge a market against its own history, not against another market\'s.'};
  const r = pipeline('CN', analysis, {data: combined});
  assert.equal(r.data._verification.status, 'PASS');
  const now = Date.parse('2026-09-10T12:05:00Z');
  const check = validateDashboardData(r.payload, {edition: 'CN', now});
  assert.deepEqual(check.errors, []); assert.equal(check.ok, true);
  assert.equal(r.payload.longTermReading.version, 'ltr.cn.v1'); assert.equal(r.payload.longTermReading.valuation.label, 'Fair');
  assert.equal(r.payload.longTermReading.stocksVsBonds.basis, 'nominal'); assert.equal(r.payload.longTermReading.measures.csi300PE.asOf, '2026-10-13');
  assert.deepEqual(r.payload.economic.map(row => row.factKey), ['gdpValue', 'cpiValue', 'unemploymentValue', 'ppiValue', 'pmiValue', 'cgb10Y', 'csi300PE', 'csi300Turnover']);
  assert.deepEqual(r.payload.economic.find(row => row.factKey === 'cpiValue'), {label: 'Inflation/CPI', period: 'Sep 2026', factKey: 'cpiValue', value: '+0.9%'});
  assert.deepEqual(r.payload.sources, ['Yahoo Finance', 'European Central Bank', 'China Securities Index Co.', 'ChinaBond', 'National Bureau of Statistics of China (www.stats.gov.cn)', 'World Bank', 'Google News']);
  assert.match(r.message, /🧭 <b>LONG-TERM READING<\/b>/); assert.match(r.message, /CSI 300 P\/E <code>13\.10<\/code> <i>\(2026-10-13\)<\/i>/);
  assert.match(r.message, /vs 10Y government bond <code>1\.65%<\/code> <i>\(nominal\)<\/i>/);
  assert.match(r.message, /📈 <b>TREND<\/b> CSI 300 <code>-9\.9%<\/code>/); assert.match(r.message, /🏦 <b>RATES<\/b> 10Y bond <code>1\.65%<\/code> <i>\(2026-10-14\)<\/i>\n/); assert.match(r.message, /TURNOVER<\/b> CSI 300 <code>¥368bn<\/code>/);
  assert.match(r.message, /PPI <code>\+5\.0%<\/code> \(Sep 2026\) · PMI <code>50\.1<\/code> \(Sep 2026\)/);
  // Every cited new key renders its evidence under the claim, with a reader-facing label.
  assert.match(r.message, /evidence: CSI 300 vs 200D-MA -9\.9%; Trend Signal Death Cross/);
  assert.match(r.message, /evidence: PPI \+5\.0%; CPI \+0\.9%/); assert.match(r.message, /evidence: CSI 300 P\/E 13\.10/);
  assert.match(r.message, /Yahoo Finance · European Central Bank · CSI · ChinaBond · NBS \(www\.stats\.gov\.cn\) · World Bank · Google News/);
  assert.ok(r.message.length <= 3900, 'message is ' + r.message.length + ' characters');
  for (const tag of ['b', 'i', 'code', 'pre', 'blockquote']) {
    assert.equal((r.message.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length, (r.message.match(new RegExp('</' + tag + '>', 'g')) || []).length, tag + ' tags balance');
  }
  // A US-shaped reading under the China edition is refused, and a tampered P/E is caught.
  const tampered = structuredClone(r.payload); tampered.longTermReading.measures.csi300PE.value = '9.0';
  assert.equal(validateDashboardData(tampered, {edition: 'CN', now}).ok, false);
  const wrongBasis = structuredClone(r.payload); delete wrongBasis.longTermReading.stocksVsBonds.basis;
  assert.ok(validateDashboardData(wrongBasis, {edition: 'CN', now}).errors.some(e => e.includes('stocksVsBonds.basis')));
});

test('without a loan prime rate the China brief keeps the bond yield, and names neither the rate nor its source (W80)', () => {
  const fixture = publishedSourceFixture('CN');
  const combined = runNode('combine-all-data1', [{json: {...fixture.data, ...OCT14, lpr1Y: 'N/A', lpr5Y: 'N/A', lprDate: 'N/A'}}], {state: {}})[0].json;
  const r = pipeline('CN', fixture.analysis, {data: combined});
  assert.match(r.message, /\n🏦 <b>RATES<\/b> 10Y bond <code>1\.65%<\/code> <i>\(2026-10-14\)<\/i>\n/);
  assert.ok(r.payload.economic.some(row => row.factKey === 'cgb10Y' && row.value === '1.65%'));
  // Neither the post, nor the dashboard file, nor the summary the AI reads.
  assert.doesNotMatch([r.message, JSON.stringify(r.payload), combined.longTermSummary].join('\n'), /lpr|loan prime|nifc/i);
  assert.deepEqual(validateDashboardData(r.payload, {edition: 'CN', now: Date.parse('2026-09-10T12:05:00Z')}).errors, []);
});

// The page's own tile, run from docs/app.js.
const TILE_SOURCE = /\n {2}function renderChinaRates\(tile, bond\) \{[\s\S]*?\n {2}\}\n/.exec(readFileSync('docs/app.js', 'utf8').replaceAll('\r\n', '\n'))[0];
function ratesTile(payload) {
  const parts = {'.curve-value': {}, '.curve-label': {}}, tile = {hidden: false, dataset: {}, querySelector: name => parts[name]};
  vm.runInNewContext(TILE_SOURCE + 'renderChinaRates(tile, bond);', {tile, bond: payload.economic.find(row => row.factKey === 'cgb10Y')});
  return tile.hidden ? null : [parts['.curve-value'].textContent, parts['.curve-label'].textContent];
}
test('the bond yield shows its own date, however old, and nothing stands in for a missing one (W82)', () => {
  const brief = given => {
    const fixture = publishedSourceFixture('CN');
    const combined = runNode('combine-all-data1', [{json: {...fixture.data, ...OCT14, lpr1Y: 'N/A', lpr5Y: 'N/A', lprDate: 'N/A', ...given}}], {state: {}})[0].json;
    return pipeline('CN', fixture.analysis, {data: combined});
  };
  // The day before the brief, as on every weekday, and the last curve before a holiday week.
  for (const date of ['2026-10-13', '2026-09-30']) {
    const {message, payload} = brief({cgb10YDate: date});
    assert.match(message, new RegExp('\n🏦 <b>RATES</b> 10Y bond <code>1\\.65%</code> <i>\\(' + date + '\\)</i>\n'));
    assert.deepEqual(ratesTile(payload), ['1.65%', '10-year government bond · as of ' + date]);
  }
  // W83: no date, no yield. A yield without its day is left out like a missing one, and so is the comparison with stocks.
  for (const given of [{cgb10Y: 'N/A', cgb10YDate: 'N/A'}, {cgb10YDate: 'N/A'}, {cgb10YDate: ''}, {cgb10YDate: undefined}, {cgb10YDate: 'today'}, {cgb10YDate: '2026-13-45'}]) {
    const {message, payload} = brief(given), name = JSON.stringify(given);
    assert.doesNotMatch(message, /<b>RATES<\/b>|10Y|1\.65|Stocks vs bonds|ChinaBond/, name);
    assert.doesNotMatch(JSON.stringify(payload), /cgb10Y"|10Y government bond|1\.65|ChinaBond|lpr|"bonds"/i, name);
    assert.equal(ratesTile(payload), null, name);
    assert.equal(payload.longTermReading.valuation.label, 'Fair', 'the valuation does not need the yield');
    assert.deepEqual(payload.longTermReading.changes.map(change => change.kind), ['valuation', 'valuation']);
    assert.deepEqual(validateDashboardData(payload, {edition: 'CN', now: Date.parse('2026-09-10T12:05:00Z')}).errors, [], name);
  }
  // The page follows the same rule for a file published before it.
  for (const period of [undefined, '', 'N/A']) assert.equal(ratesTile({economic: [{factKey: 'cgb10Y', value: '1.65%', period}]}), null);
});

test('a run that still carries the loan prime rate does not print it, on either surface (W83)', () => {
  const fixture = publishedSourceFixture('CN');
  const combined = runNode('combine-all-data1', [{json: {...fixture.data, ...OCT14}}], {state: {}})[0].json;
  assert.deepEqual([combined.lpr1Y, combined.longTermReading.rates.lpr5Y], ['3.00%', '3.50%'], 'the old run does carry it');
  const {message, payload} = pipeline('CN', fixture.analysis, {data: combined});
  assert.doesNotMatch(message + JSON.stringify(payload), /lpr|loan prime|nifc|3\.00%|3\.50%|2026-09-20/i);
  assert.equal(payload.facts.cgb10Y, '1.65%');
  assert.deepEqual(payload.longTermReading.rates, {cgb10Y: '1.65%'});
  assert.deepEqual(validateDashboardData(payload, {edition: 'CN', now: Date.parse('2026-09-10T12:05:00Z')}).errors, []);
  // A commentary that rests on it is withheld, as for any reading the brief does not have.
  const citing = {...fixture.analysis, claims: [{claim: 'Policy rates stayed low.', basedOn: ['lpr1Y'], direction: 'neutral'}]};
  const withheld = pipeline('CN', citing, {data: combined});
  assert.equal(withheld.data._verification.status, 'PASS', 'the check before this one accepted it');
  assert.deepEqual([withheld.payload.verification.status, withheld.payload.verification.reasonCodes], ['withheld', ['FACT_UNAVAILABLE']]);
  assert.doesNotMatch(withheld.message + JSON.stringify(withheld.payload), /lpr|Policy rates stayed low/i);
});

test('the AI is no longer given a loan prime rate, and a claim that cites the bond yield shows its day (W83)', () => {
  const template = JSON.parse(readFileSync('scripts/workflow-template.json', 'utf8'));
  const prompts = template.nodes.filter(({parameters}) => /json\.cgb10Y /.test(parameters.text || ''));
  assert.deepEqual(prompts.map(({name}) => name).sort(), ['China Market LLM Chain', 'Groq Analyst1']);
  for (const {parameters} of prompts) assert.doesNotMatch(parameters.text, /lpr|loan prime/i);
  const fixture = publishedSourceFixture('CN');
  const {message} = pipeline('CN', {...fixture.analysis, claims: [{claim: 'The government bond yield stayed low.', basedOn: ['cgb10Y'], direction: 'neutral'}]}, {data: {...fixture.data, ...OCT14}});
  assert.match(message, /evidence: 10Y gov bond 1\.65% \(2026-10-14\)/);
});

test('the US brief has no Chinese bond day, and keeps its own bonds and rates (W83)', () => {
  const {data, analysis} = publishedSourceFixture('US');
  const {message, payload} = pipeline('US', analysis, {data: runNode('combine-all-data', [{json: {...data, buffettIndicator: '220%'}}], {state: {}})[0].json});
  assert.match(message, /Stocks vs bonds · /);
  assert.equal(payload.longTermReading.stocksVsBonds.realYield10Y, 1.2);
  assert.equal(payload.longTermReading.rates.curve, '+0.44%');
  assert.ok(payload.longTermReading.changes.some(change => change.kind === 'rates'));
});

test('without the new sources the China edition still publishes as before: no reading block, no reading key, the three annual rows', () => {
  const fixture = publishedSourceFixture('CN');
  const combined = runNode('combine-all-data1', [{json: fixture.data}], {state: {}})[0].json;
  const r = pipeline('CN', fixture.analysis, {data: combined});
  const check = validateDashboardData(r.payload, {edition: 'CN', now: Date.parse('2026-09-10T12:05:00Z')});
  assert.deepEqual(check.errors, []);
  assert.equal(Object.hasOwn(r.payload, 'longTermReading'), false); assert.equal(r.payload.economic.length, 3);
  assert.doesNotMatch(r.message, /LONG-TERM READING/);
  assert.doesNotMatch(r.message, /TREND<\/b> CSI 300/);
});
