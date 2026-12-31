import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {ADDRESSES, COMMITTED, SERVED, lastBrief, publishers, refused} from './helpers/publishers.mjs';
import {runWorkflow} from './helpers/workflow.mjs';

// A brief from its trigger to the post and the published file, along the workflow's own connections (W80). The publishers
// answer with made-up figures in their own formats. The test stand has no step that asks a model: a run that reached one
// would stop there.
const EDITIONS = {
  US: {trigger: 'Daily US Trigger', now: Date.parse('2026-12-30T13:00:30Z'), file: 'docs/data/latest-us.json', key: 'lastUs'},
  CN: {trigger: 'Daily CN Trigger', now: Date.parse('2026-12-30T08:30:30Z'), file: 'docs/data/latest-cn.json', key: 'lastCn'},
};
const WEEKLY = {trigger: 'Weekly Report Trigger', now: Date.parse('2027-01-03T00:00:30Z')};
// The record as the ledger keeps it, with the index's own change in every grade.
const grade = (date, scoredDate, result) => ({date, sentiment: 'Bearish', verdict: 'PASS', claims: 2, phase: 'beta', priorDate: date, priorSentiment: 'Bearish', scoredDate, session: scoredDate, actualChange: '-7.77%', result});
const RECORD = () => Object.fromEntries(['mpLedger', 'mpTrackRecord', 'mpLongTerm'].map(kept => [kept, Object.fromEntries(['US', 'CN'].map(edition => [edition,
  kept === 'mpLongTerm' ? {firstSeen: '2026-07-14', valuation: 'Expensive'} : [grade('2026-12-28', '2026-12-29', 'hit'), grade('2026-12-29', '2026-12-30', 'miss')]]))]));
const run = (edition, {answers = {}, state = RECORD(), ...options} = {}) => {
  const {trigger, now} = EDITIONS[edition], respond = publishers(edition, now, answers);
  return runWorkflow(trigger, {respond, now, state, ...options}).then(result => ({...result, unknown: respond.unknown}));
};
const published = ({published: [file]}) => JSON.parse(file.content);
const everythingOutside = ({sent, published: files, asked, logs}) => JSON.stringify([sent, files, asked, logs]);

for (const [edition, {file, now}] of Object.entries(EDITIONS)) {
  test(`${edition}: one post and one file, from the allowed publishers only, and the stored record is untouched`, async () => {
    const result = await run(edition), {sent, published: files, asked, ran, logs, state} = result;
    assert.deepEqual([sent.length, files.length, files[0].path], [1, 1, file]);
    assert.deepEqual(result.unknown, []);
    const allowed = [...Object.values(ADDRESSES[edition]), COMMITTED, SERVED];
    for (const url of asked) assert.ok(allowed.some(start => url.startsWith(start)), url);
    assert.equal(new Set(asked).size, asked.length, 'nothing is asked for twice');
    assert.deepEqual(logs, ['✅ [MarketPulse][DATA-HEALTH] OK - all ' + {US: 9, CN: 8}[edition] + ' figures read']);
    // The eight steps that are switched off did not run, and no call or grade was added for the day.
    for (const name of ran) assert.doesNotMatch(name, /Combine|Chain|Analyst\d?$|Verify|Gemini|Groq|Model/);
    assert.equal(JSON.stringify(state), JSON.stringify(RECORD()));
    const data = published(result);
    assert.deepEqual(validateBrief(data, {edition, now}).errors, []);
    assert.deepEqual([data.health, data.generatedAt], [{status: 'OK', missing: []}, new Date(now).toISOString()]);
    // The buttons under the post, and the length Telegram allows.
    assert.deepEqual(sent[0].buttons.map(([, url]) => new URL(url).protocol), ['https:', 'https:', 'https:']);
    assert.ok(sent[0].text.replaceAll(/<[^>]+>/g, '').length < 4096);
  });

  // An old step still in place, an old run started again, or yesterday's file: whatever it carries, it stays there.
  test(`${edition}: old values in a run, in the last brief or in the record reach no post, file, link, next brief or summary`, async () => {
    const OLD = {sp500: 'PLANTED', sp500Change: 'PLANTED', csi300: 'PLANTED', csi300PE: 'PLANTED', lpr1y: 'PLANTED', lprValue: 'PLANTED', fearGreedValue: 'PLANTED', shillerPE: 'PLANTED', newsSource: 'PLANTED', watchlistSummary: 'PLANTED',
      headlinesList: ['PLANTED'], headlinesLinks: ['https://planted.example/'], stockDetails: [{name: 'PLANTED', price: 'PLANTED'}], longTermReading: {verdict: 'PLANTED'}, indexSessions: {sp500: {source: 'PLANTED'}},
      analysis: 'PLANTED', sentiment: 'PLANTED', confidence: 'PLANTED', claims: [{claim: 'PLANTED'}], _verification: {approved: true, status: 'PASS'}, message: 'PLANTED', dashboardJson: 'PLANTED', commitMessage: 'PLANTED', error: 'PLANTED'};
    const last = {...lastBrief(now), ...OLD, facts: OLD, screener: [OLD], news: {items: [OLD]}, trackRecord: {accuracy: 'PLANTED'}};
    const state = RECORD();
    for (const kept of [state.mpLedger, state.mpTrackRecord]) for (const entries of Object.values(kept)) for (const entry of entries) Object.assign(entry, {verdict: 'PLANTED', actualChange: 'PLANTED', priorSentiment: 'PLANTED', summary: 'PLANTED'});
    state.mpLongTerm[edition] = {firstSeen: 'PLANTED', valuation: 'PLANTED'};
    const before = JSON.stringify(state), planted = (body, name) => (/Stock Prices/.test(name) ? 'return [{json: ' + JSON.stringify(OLD) + '}];' : body);
    const result = await run(edition, {state, answers: {[EDITIONS[edition].key]: last}, edit: planted}), clean = await run(edition);
    assert.ok(JSON.stringify(result.outputs).includes('PLANTED'), 'the values are in the run');
    assert.doesNotMatch(everythingOutside(result), /planted/i);
    // With them the brief is, to the letter, the one without them.
    assert.deepEqual([result.sent, result.published], [clean.sent, clean.published]);
    assert.equal(JSON.stringify(state), before, 'and the record keeps what it had');

    // The next brief starts from this file, and the Weekly reads both files and the record.
    const next = await run(edition, {state, answers: {[EDITIONS[edition].key]: published(result)}, edit: planted});
    assert.doesNotMatch(everythingOutside(next), /planted/i);
    const respond = publishers('weekly', WEEKLY.now, {lastUs: last, lastCn: last});
    const weekly = await runWorkflow(WEEKLY.trigger, {respond, now: WEEKLY.now, state});
    assert.equal(weekly.sent.length, 1);
    assert.doesNotMatch(everythingOutside(weekly), /planted/i);
    assert.equal(JSON.stringify(state), before);
  });

  test(`${edition}: when nothing can be read there is one post that says so, and no file`, async () => {
    const answers = Object.fromEntries(Object.keys({...ADDRESSES[edition], list: 0, prices: 0, calendar: 0, lastUs: 0, lastCn: 0}).map(name => [name, name === 'list' ? [refused] : refused]));
    // The fetch reads nothing, it breaks as a whole, or n8n stops it: the step then hands on what it was given, just as one
    // that is switched off does.
    const stopped = nodes => { for (const [name, node] of Object.entries(nodes)) if (name.startsWith('Fetch All')) node.disabled = true; };
    for (const options of [{answers}, {edit: (body, name) => (name.startsWith('Fetch All') ? 'throw new Error("PLANTED");' : body)}, {change: stopped}]) {
      const result = await run(edition, options), {sent: [{text}], sent, published: files, state} = result;
      assert.deepEqual([sent.length, files.length], [1, 0]);
      assert.match(text, /\n\n🚨 <b>DATA OUTAGE<\/b> - most sources could not be read for this brief[.:]/);
      assert.match(text, /\n\n⚠️ <b>RELEASES UNAVAILABLE<\/b> - /);
      assert.ok(text.includes('<i>No source could be read for this brief.</i>') && !text.includes('PLANTED'));
      assert.ok(!result.ran.includes('Publish Dashboard Data' + (edition === 'CN' ? '1' : '')));
      assert.equal(JSON.stringify(state), JSON.stringify(RECORD()));
    }
  });
}

// One figure that may be shown and one that may not, for each market, from the request to the reader.
test('followed through a run: the Treasury\'s 10-year yield and China\'s bond yield arrive, the S&P 500 and the CSI 300 are a link', async () => {
  const [us, cn] = await Promise.all([run('US'), run('CN')]);
  for (const [result, start, label, value, note] of [[us, ADDRESSES.US.treasury, '10-year Treasury', '4.94%', 'Dec 29'], [cn, ADDRESSES.CN.bond, '10-year government bond yield', '1.62%', 'Dec 29']]) {
    assert.ok(result.asked.some(url => url.startsWith(start)));
    assert.ok(result.sent[0].text.includes(label + ' <code>' + value + '</code>'));
    assert.deepEqual(published(result).sections[0].rows.filter(row => row.label === label).map(row => [row.value, row.note]), [[value, note]]);
  }
  for (const [result, name] of [[us, /S&(?:amp;)?P 500|SP500/], [cn, /CSI 300/]]) {
    assert.ok(!result.asked.some(url => /yahoo|stlouisfed|csindex|sse\.com|szse|hkex|cnn|multpl/.test(url)));
    const {sections} = published(result), look = sections.find(({id}) => id === 'look');
    // Its name stands in one line of links and nowhere else, and no number stands beside it.
    assert.equal(result.sent[0].text.split('\n').filter(line => name.test(line)).length, 1);
    assert.deepEqual(sections.filter(section => name.test(JSON.stringify(section))).map(({id}) => id), ['look']);
    for (const {lead, items} of look.links) assert.doesNotMatch(lead + items.map(item => item.name).join(), /\d[\d,]*\.\d|%/);
  }
});

test('a paused call is no outage: the brief is whole, the page alone says that the calls are paused, and nothing is counted for the day', async () => {
  for (const edition of ['US', 'CN']) {
    const paused = await run(edition), partial = await run(edition, {answers: {prices: refused}}), PAUSED = 'Daily AI calls are paused. The figures below cover past calls only.\nCumulative score from Dec 28 to Dec 30: 1 of 2 calls right.';
    for (const result of [paused, partial]) {
      assert.equal(published(result).sections.at(-1).text, PAUSED);
      assert.doesNotMatch(result.sent[0].text, /🎯|record|paused|\bcalls?\b/i);
    }
    assert.doesNotMatch(paused.sent[0].text, /OUTAGE|PARTIAL|UNAVAILABLE|withheld/);
    assert.deepEqual([published(paused).health.status, published(paused).trackRecord.status], ['OK', 'paused']);
    // A missing figure is told as such.
    assert.ok(partial.sent[0].text.includes('⚠️ <b>PARTIAL DATA</b> - not available for this brief: gold'));
    assert.equal(published(partial).health.status, 'DEGRADED');
    assert.deepEqual(published(partial).history, published(paused).history);
  }
});
