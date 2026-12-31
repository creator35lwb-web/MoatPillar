import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {approvedPayload} from './dashboard-contract-fixtures.mjs';
import {runNode, groundTruth} from './helpers/n8n.mjs';

// W4: beside the hit rate, how often the market fell on the same judged days. A call that never
// changes scores exactly that share, so the hit rate alone flatters it.
const entry = (priorDate, actualChange, result, scoredDate = priorDate) =>
  ({priorDate, scoredDate, priorSentiment:'Cautiously Bearish', actualChange, result, band:0.25, phase:'beta'});
const combine = (edition, tr) =>
  runNode('combine-all-data' + (edition === 'CN' ? '1' : ''), [{json:groundTruth(edition)}], {state:{mpLedger:{[edition]:[]}, mpTrackRecord:{[edition]:tr}}})[0].json;

test('the base rate counts the judged days only, beside the same hit rate', () => {
  for (const edition of ['US', 'CN']) {
    const r = combine(edition, [entry('2026-09-01', '-1.00%', 'hit'), entry('2026-09-02', '+0.50%', 'miss'),
      entry('2026-09-03', '+0.10%', 'flat'), entry('2026-09-04', '-0.30%', 'hit')]);
    assert.equal(r.trackRecordAccuracy, '2/3 (67%) · 1 too flat to judge');
    assert.equal(r.trackRecordBaseline, 'the market fell on 2 of those 3 days');
  }
  assert.equal(combine('US', [entry('2026-09-01', '+0.40%', 'miss')]).trackRecordBaseline, 'the market did not fall on that day');
  assert.equal(combine('US', [entry('2026-09-01', '-0.40%', 'hit')]).trackRecordBaseline, 'the market fell on that day');
  assert.equal(combine('US', [entry('2026-09-01', '+0.10%', 'flat')]).trackRecordBaseline, '', 'no judged day, no comparison');
  assert.equal(combine('US', []).trackRecordBaseline, '');
});

test('the contract accepts a brief with the comparison, and those from before it', () => {
  for (const edition of ['US', 'CN']) {
    const accepts = more => validateDashboardData({...approvedPayload(edition), trackRecord:{accuracy:'2/3 (67%)', last:'', ...more}}, {edition, now:Date.parse('2026-09-10T12:05:00Z')}).ok;
    assert.equal(accepts({baseline:'the market fell on 2 of those 3 days'}), true);
    for (const bad of [42, 'x'.repeat(201)]) assert.equal(accepts({baseline:bad}), false);
    assert.equal(accepts({}), true, 'payloads from before W4 stay valid');
  }
});
