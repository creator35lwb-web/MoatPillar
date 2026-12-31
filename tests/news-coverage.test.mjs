import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newsPresentation, verificationPresentation} from '../docs/dashboard-state.mjs';
import {validateBrief} from '../.github/scripts/validate-brief.mjs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {approvedPayload} from './dashboard-contract-fixtures.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {china, item, planned, refused, releasePage, us} from './helpers/releases.mjs';

// W76 and W77. On 2026-12-28 Google News refused the China edition's request: the brief had no headlines, did not say
// so, and still credited Google News. Since W77 the brief lists selected official releases instead. Each case below runs
// the real fetch code, then follows the outcome to the post and the dashboard.
const RUN = '2026-09-10T12:00:00.000Z', NEXT = '2026-09-11T12:00:00.000Z', NOW = Date.parse(NEXT);
const LAST = {generatedAt: '2026-09-09T12:00:00.000Z', officialReleases: {memory: {since: '2026-08-01T12:00:00.000Z', shown: {}, months: {'Consumer prices (CPI)': 'Aug 2026', Unemployment: 'Aug 2026'}}}};
const HOMES = item({title: 'New Home Sales', at: 'Wed, 09 Sep 2026 10:00:00 EDT', link: 'https://www.census.gov/homes',
  text: 'Sales of new single-family houses in August 2026 were at a seasonally adjusted annual rate of 600,000.<p><br>August 2026: -4.0* % Change<br></p>'});
const OUTPUT = ['2026-09-10', '2026年8月份规模以上工业增加值增长5.2%', 'output'], OUTPUT_PAGE = {output: releasePage('2026/09/10 10:00', '8月份，规模以上工业增加值同比实际增长5.2%。')};

const fetchUs = request => us({cpi: '2026-08', jobs: '2026-08', previous: LAST, now: RUN, ...request});
const fetchCn = request => china({previous: LAST, now: RUN, ...request});
const CASES = {
  US: {
    delivered: () => fetchUs({census: [HOMES]}),
    quiet: () => fetchUs({}),
    partial: () => fetchUs({gdp: refused, census: '<!doctype html><title>Before you continue</title>'}),
    failed: () => fetchUs({gdp: refused, income: refused, census: refused, fed: refused, cpi: null, jobs: null}),
  },
  CN: {
    delivered: () => fetchCn({rows: [OUTPUT], releases: OUTPUT_PAGE}),
    quiet: () => fetchCn({}),
    partial: () => fetchCn({rows: [['', OUTPUT[1], 'output']]}),
    failed: () => fetchCn({pages: [refused]}),
  },
};
const STATUSES = ['delivered', 'quiet', 'partial', 'failed'];
const SECTION = '📢 <b>SELECTED OFFICIAL RELEASES</b> · <i>found since our last check</i>\n', AFTER = '\n\n🔎 <b>LOOK IT UP</b>\n';
const UNAVAILABLE = '⚠️ <b>RELEASES UNAVAILABLE</b> - the official publishers could not be read for this brief.\n\n';
const NOTES = {
  US: {
    delivered: ['Census Bureau links open the newest release.'],
    quiet: ['None. Checked: Federal Reserve, BEA, Census Bureau, BLS.'],
    partial: ['None found. Checked: Federal Reserve, BEA (personal income), BLS.', 'Not read: BEA (GDP), Census Bureau.'],
    failed: ['None listed: no publisher could be read.'],
  },
  CN: {
    delivered: [],
    quiet: ['None. Checked: National Bureau of Statistics.'],
    partial: ['None found. Checked: National Bureau of Statistics.', 'Left out, without a readable date or period: Industrial output.'],
    failed: ['None listed: no publisher could be read.'],
  },
};
const LINE = {
  US: '• Sales of new single-family houses in August 2026 were at a seasonally adjusted annual rate of 600,000. <a href="https://www.census.gov/homes">Census Bureau, Sep 9</a>',
  CN: '• Industrial output rose 5.2% from a year earlier in August 2026. <a href="https://www.stats.gov.cn/sj/zxfb/202609/output.html">National Bureau of Statistics, Sep 10</a>',
};
// What the post holds for each outcome. The section stands between the figures and the pages to look things up.
const post = (edition, status) => {
  if (status === 'failed') return UNAVAILABLE;
  return '\n\n' + SECTION + [...(status === 'delivered' ? [LINE[edition]] : []), ...NOTES[edition][status].map(note => '<i>' + note + '</i>')].join('\n') + AFTER;
};
// In these cases neither publisher supplies a figure, so it is credited for a release or not at all.
const CREDIT = {US: 'US Census Bureau', CN: 'National Bureau of Statistics of China (www.stats.gov.cn)'};
// The figures that these cases take away, by the name that a notice has for them: in the US they wait for their release.
const HELD = {US: ['GDP', 'consumer prices', 'unemployment'], CN: ['consumer prices', 'producer prices', 'manufacturing PMI']};
const ALL = {US: ['Treasury yields', 'Fed target range', 'financial stress', 'dollar index', 'gold', 'oil', ...HELD.US], CN: ['government bond yield', 'yuan', 'gold', ...HELD.CN, 'GDP', 'unemployment']};
const STATE = () => Object.fromEntries(['mpLedger', 'mpTrackRecord'].map(kept => [kept, Object.fromEntries(['US', 'CN'].map(edition => [edition,
  [{date: '2026-09-08', sentiment: 'Bearish', phase: 'beta', priorDate: '2026-09-08', scoredDate: '2026-09-09', result: 'hit', actualChange: '-1.11%'}]]))]));
const written = (edition, data, options) => writeBrief(edition, data, {state: STATE(), now: RUN, ...options});
const contractErrors = (edition, payload) => validateBrief(payload, {edition, now: NOW}).errors;

for (const edition of ['US', 'CN']) {
  for (const status of STATUSES) {
    test(`${edition}: "${status}" reaches the post and the dashboard, and nobody is credited without a release`, async () => {
      const {data} = await CASES[edition][status](), {message, payload} = written(edition, data);
      for (const kind of STATUSES) assert.equal(message.includes(post(edition, kind)), kind === status, kind + ' in the post');
      assert.equal(message.includes('OFFICIAL RELEASES'), status !== 'failed');
      const newest = Object.fromEntries(Object.entries(payload.figures).map(([key, {at}]) => [key, at]));
      assert.deepEqual([payload.officialReleases, payload.officialReleases.status], [{...data.officialReleases, memory: {...data.officialReleases.memory, newest}}, status]);
      assert.deepEqual(contractErrors(edition, payload), []);
      const delivered = status === 'delivered', sources = message.slice(message.indexOf('📎'));
      assert.deepEqual([payload.credits.some(({name}) => name === CREDIT[edition]), sources.includes(CREDIT[edition])], [delivered, delivered]);
      const shown = newsPresentation(payload);
      assert.equal(shown.title, 'Selected official releases');
      assert.match(shown.hint, /Company news and .*not covered\.$/);
      assert.deepEqual([shown.items.length, shown.notes, shown.alert], [delivered ? 1 : 0, NOTES[edition][status],
        status === 'failed' ? 'The official publishers could not be read for this brief, so it lists no releases.' : '']);
      // The figures are published whatever happens to the releases.
      assert.match(message, /<b>MARKETS<\/b>/);
      assert.ok(payload.sections.some(({id}) => id === 'rates'));
    });
  }

  test(`${edition}: missing figures and missing releases are two separate notices`, async () => {
    const named = names => '⚠️ <b>PARTIAL DATA</b> - not available for this brief: ' + names.join(', ') + '.\n\n';
    const both = written(edition, (await CASES[edition].failed()).data);
    assert.ok(both.message.includes(named(HELD[edition]) + UNAVAILABLE));
    assert.deepEqual(both.payload.health, {status: 'DEGRADED', missing: HELD[edition]}, 'the releases are not counted among the figures');
    // On a quiet day too: GDP of the end of 2025 is too old for September, and China's list names no prices of the month.
    const {data} = await CASES[edition].quiet(), {gold, ...figures} = data.figures, figuresOnly = written(edition, {...data, figures}).message;
    assert.ok(gold && figuresOnly.includes(named(edition === 'US' ? ['gold', 'GDP'] : ['gold', ...HELD.CN])) && !figuresOnly.includes('RELEASES UNAVAILABLE'));
  });

  test(`${edition}: apart from their section and their credit, the releases change nothing in a brief or in the record`, async () => {
    const [delivered, quiet] = await Promise.all(['delivered', 'quiet'].map(async status => {
      const {data} = await CASES[edition][status]();
      return {figures: data.figures, health: data._health, ...written(edition, data)};
    }));
    for (const what of ['figures', 'health', 'state']) assert.deepEqual(delivered[what], quiet[what], what);
    assert.deepEqual(delivered.state, STATE());
    const rest = ({payload}) => ({...payload, officialReleases: null, credits: null});
    assert.deepEqual(rest(delivered), rest(quiet));
    const outside = ({message}) => message.replace(/📢[\s\S]*?\n\n/, '').replace(/📎 <i>.*<\/i>/, '');
    assert.equal(outside(delivered), outside(quiet));
  });

  test(`${edition}: the record of the list goes through the published file into the next brief`, async () => {
    const {payload} = written(edition, (await CASES[edition].delivered()).data), read = JSON.parse(JSON.stringify(payload));
    // The older release on each publisher's list is on record as well, as one that no brief has listed.
    assert.deepEqual(read.officialReleases.memory.shown, edition === 'US' ? {'Fed policy decision|monetary20260501a': null, 'New home sales|August 2026': RUN}
      : {'Retail sales|January–April 2026': null, 'Industrial output|August 2026': RUN});
    const again = {US: () => fetchUs({census: [HOMES], previous: read, now: NEXT}), CN: () => fetchCn({rows: [OUTPUT], releases: OUTPUT_PAGE, previous: read, now: NEXT})}[edition];
    assert.equal((await again()).data.officialReleases.status, 'quiet');
  });

  // Six releases: the first three with their sentence, the others in one line, every one with its publisher and date.
  const SENTENCE = 'A long release sentence.';
  const RELEASES = [...'ABCDEF'].map((letter, i) => ({name: 'Release ' + letter, period: i === 5 ? null : 'August 2026', publisher: 'BEA', from: 'BEA, Sep 9' + (i === 1 ? ' (missed by the last brief)' : ''),
    published: '2026-09-09T12:30:00.000Z', text: SENTENCE, url: 'https://example.gov/' + letter.toLowerCase()}));
  const oneLine = ({name, period, from, url}) => '• <a href="' + url + '">' + name + (period ? ', ' + period : '') + '</a> · ' + from;
  const UNREAD = 'Not read: Census Bureau.', NOTE = '\n<i>' + UNREAD + '</i>';
  async function withReleases(items) {
    const {data} = await CASES[edition].quiet();
    return written(edition, {...data, officialReleases: {...data.officialReleases, status: 'delivered', gaps: ['Census Bureau'], notes: [UNREAD], items}});
  }
  // Telegram counts what is left of a message once its markup is read.
  const lengthOf = message => message.replaceAll(/<[^>]*>/g, '').replaceAll(/&(?:amp|lt|gt);/g, '_').length;
  test(`${edition}: every release keeps its publisher, its date and its remark, however short the post`, async () => {
    const {message, payload, logs} = await withReleases(RELEASES);
    assert.ok(message.includes(SECTION + RELEASES.slice(0, 3).map(({url, from}) => '• ' + SENTENCE + ' <a href="' + url + '">' + from + '</a>').join('\n') + '\n'
      + RELEASES.slice(3).map(oneLine).join('\n') + NOTE + AFTER));
    assert.deepEqual([payload.officialReleases.items, logs], [RELEASES, []]);
    // Too long: the sentences go first. The dashboard keeps them.
    const long = RELEASES.map(release => ({...release, text: (SENTENCE + ' ').repeat(40).trim()})), first = await withReleases(long);
    assert.ok(first.message.includes(SECTION + RELEASES.map(oneLine).join('\n') + NOTE + AFTER) && !first.message.includes(SENTENCE));
    assert.equal(newsPresentation(first.payload).items[0].text, long[0].text);
    // Still too long: the post says how many there are, and that the dashboard has each of them.
    const many = Array.from({length: 40}, (_, i) => ({...long[0], name: 'A release with a rather long name, about one part of the economy, number ' + i})), second = await withReleases(many);
    assert.ok(second.message.includes(SECTION + '40 in all, on the dashboard.' + NOTE + AFTER));
    assert.equal(newsPresentation(second.payload).items.length, 40);
    for (const shortened of [first, second]) {
      assert.ok(lengthOf(shortened.message) <= 4096);
      assert.match(shortened.logs.join(), /\[TG-COMPACT\] post shortened to \d+ characters/);
      // Everything else stands as in the full post, the credits and the sentences of the publishers included.
      const outside = text => text.replace(/📢[\s\S]*?\n\n/, '');
      assert.equal(outside(shortened.message), outside(message));
    }
  });

  test(`${edition}: when the step breaks or leaves no trace, the brief says so and the next one starts a new record`, async () => {
    const fetch = {US: fetchUs, CN: fetchCn}[edition];
    const {data} = await fetch({edit: code => code.replace(/return \{gather(?=[,}])/, "return {gather: async () => { throw new Error('broken'); }")});
    assert.equal(data._health.failed.at(-1).msg, 'broken');
    assert.deepEqual(data.officialReleases, undefined);
    const broken = written(edition, data);
    assert.ok(broken.message.includes(UNAVAILABLE) && !broken.message.includes('OFFICIAL RELEASES'));
    assert.deepEqual([broken.payload.officialReleases.status, broken.payload.officialReleases.memory, contractErrors(edition, broken.payload)], ['failed', null, []]);
    const next = await fetch({previous: broken.payload, now: NEXT});
    assert.ok(next.data.officialReleases.notes.includes('The record of earlier briefs could not be read, so a release may be missing or repeated.'));
  });

  test(`${edition}: without any figure, the notice, the section and the source line agree, and nothing is published`, async () => {
    for (const status of STATUSES) {
      const {data} = await CASES[edition][status](), {message, payload, logs} = written(edition, {...data, figures: {}, _health: {status: 'OUTAGE', missing: ['another name']}});
      assert.equal(payload, null, 'the dashboard keeps the brief before');
      assert.match(logs.join(), /\[PUBLISH-GUARD\] dashboard publish SKIPPED \(figures=0, health=OUTAGE\)/);
      assert.ok(message.includes('🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief: ' + ALL[edition].join(', ') + '.\n\n'));
      assert.ok(message.includes(status === 'failed' ? UNAVAILABLE : post(edition, status).slice(2)), status);
      assert.ok(message.includes(status === 'delivered' ? '📎 <i>Releases: ' + CREDIT[edition] + (edition === 'CN' ? ', releases in Chinese' : '') + '</i>\n' : '<i>No source could be read for this brief.</i>\n'), status);
    }
    // A run that hands over nothing at all.
    const nothing = written(edition, {});
    assert.ok(nothing.message.includes('🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief: ' + ALL[edition].join(', ') + '.\n\n' + UNAVAILABLE));
    assert.equal(nothing.payload, null);
  });
}

test('no prompt mentions the releases, and none reads a field that holds them', () => {
  const workflow = JSON.parse(readFileSync('MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json', 'utf8'));
  const prompts = ['Basic LLM Chain', 'China Market LLM Chain', 'Groq Analyst', 'Groq Analyst1'].map(name => JSON.stringify(workflow.nodes.find(node => node.name === name).parameters));
  for (const prompt of prompts) {
    assert.match(prompt, /\{\{ [^}]*headlines \}\}/, 'the place where headlines stood');
    assert.doesNotMatch(prompt, /officialReleases|official release/i);
    // Every value in a prompt is a single named field, so nothing passes the whole of the data on.
    assert.doesNotMatch(prompt, /JSON\.stringify|\$json \}\}|\.json \}\}/);
  }
});

test('US: a new month of the labour department\'s figures is a release, and its figure stands under Economy', async () => {
  const {memory} = LAST.officialReleases, previous = {...LAST, officialReleases: {memory: {...memory, months: {...memory.months, 'Consumer prices (CPI)': 'Jul 2026'}}}};
  const run = await fetchUs({previous, now: '2026-09-10T13:00:00Z', calendar: planned('2026-08', '2026-09-10T12:30:00Z')});
  const {message, payload} = written('US', run.data, {now: '2026-09-10T13:00:00Z'});
  assert.ok(message.includes('• Consumer prices (CPI): the Aug 2026 figure is out, shown under Economy. <a href="https://www.bls.gov/news.release/cpi.nr0.htm">BLS, scheduled for Sep 10</a>\n<i>BLS links open the newest release.</i>' + AFTER));
  assert.ok(message.includes('Consumer prices, 12-month change <code>+10.0%</code> <i>(Aug 2026)</i>\nUnemployment rate <code>4.0%</code> <i>(Aug 2026)</i>'));
  // The credit of the department stands with the sentence that it asks for.
  const {statement} = payload.credits.find(({name}) => name === 'US Bureau of Labor Statistics');
  assert.ok(message.includes('US Bureau of Labor Statistics, accessed Sep 10, 2026</i>\n<i>' + statement + '</i>'));
});

test('a release sentence is text, never markup, and without a page of the publisher\'s neither the post nor the page has its figures', async () => {
  const odd = HOMES.replace('August 2026 were', 'August 2026 &amp; in all &#8211; "a lot" &#8211; were'), from = link => fetchUs({census: [odd.replace('https://www.census.gov/homes', link)]});
  const {message, payload} = written('US', (await from('https://www.census.gov/homes')).data), sentence = ' in all – "a lot" – were at a seasonally adjusted annual rate of 600,000.', start = 'Sales of new single-family houses in August 2026 ';
  assert.ok(message.includes('• ' + start + '&amp;' + sentence + ' <a href="https://www.census.gov/homes">Census Bureau, Sep 9</a>\n'));
  assert.deepEqual([payload.officialReleases.items[0].text, contractErrors('US', payload)], [start + '&' + sentence, []]);
  const named = 'New home sales, August 2026: released. It came without a link to the publisher\'s own page, so its figures are left out.';
  for (const link of ['javascript:alert(1)', 'https://example.org/homes', '']) {
    const unproven = written('US', (await from(link)).data), [shown] = newsPresentation(unproven.payload).items;
    assert.ok(unproven.message.includes('• ' + named + ' Census Bureau, Sep 9\n\n'));
    assert.deepEqual([shown.text, shown.url, contractErrors('US', unproven.payload)], [named, null, []]);
    assert.doesNotMatch(unproven.message + JSON.stringify(unproven.payload), /a lot|example\.org|javascript/);
  }
});

test('the data contract refuses a list that contradicts itself, in a brief of either format', async () => {
  const lists = Object.fromEntries(await Promise.all(STATUSES.map(async status => [status, written('US', (await CASES.US[status]()).data).payload])));
  const {officialReleases: listed, ...withAi} = {...approvedPayload('US'), officialReleases: null};
  assert.equal(listed, null);
  // The briefs with an AI commentary have no figures of their own that wait or that could go back, and their Weekly reads
  // no list of gaps.
  const earlier = ({officialReleases: {pending, memory: {days, plans, newest, ...memory} = {}, ...list}}) => ({...withAi, officialReleases: {...list, memory}});
  const FORMATS = [[brief => brief, contractErrors], [earlier, (edition, payload) => validateDashboardData(payload, {edition, now: NOW}).errors]];
  for (const [format, check] of FORMATS) {
    const errorsAfter = (change, status) => {
      const copy = structuredClone(format(lists[status]));
      change(copy.officialReleases, copy);
      return check('US', copy).join(' ');
    };
    for (const status of STATUSES) assert.equal(errorsAfter(() => {}, status), '', status);
    for (const [status, wrong] of [['delivered', ['quiet', 'partial', 'failed', 'empty']], ['quiet', ['delivered', 'partial', 'failed']], ['partial', ['delivered', 'quiet', 'failed']], ['failed', ['delivered', 'quiet', 'partial']]]) {
      for (const claimed of wrong) assert.match(errorsAfter(releases => { releases.status = claimed; }, status), /officialReleases\.status/, status + ' as ' + claimed);
    }
    assert.match(errorsAfter(releases => { releases.notes = []; }, 'quiet'), /officialReleases\.status/);
    // Who was not settled is a list of its own, and the lines under the releases name it (W89).
    assert.match(errorsAfter(releases => { delete releases.gaps; }, 'quiet'), /officialReleases\.gaps: required/);
    assert.match(errorsAfter(releases => { releases.gaps = 'BEA'; }, 'quiet'), /officialReleases\.gaps/);
    assert.match(errorsAfter(releases => { releases.gaps = ['Census Bureau']; }, 'quiet'), /officialReleases\.status.*officialReleases\.gaps/, 'no quiet day with a gap');
    for (const base of ['delivered', 'partial']) {
      assert.match(errorsAfter(releases => { releases.gaps = ['Census Bureau']; releases.notes = releases.notes.filter(note => !note.includes('Census')); releases.notes.push('One more line.'); }, base), /officialReleases\.gaps: must be named/, 'a gap that no line names');
      assert.match(errorsAfter(releases => { releases.gaps = [releases.checked[0]]; releases.notes.push('Not read: ' + releases.checked[0] + '.'); }, base), /officialReleases\.gaps: names a publisher that was settled/);
      assert.match(errorsAfter(releases => { releases.checked = []; releases.gaps = []; }, base), /officialReleases\.status/, 'nobody read, and nobody missing');
    }
    // The parts of a gap can stand on several lines, and none of them may be missing (W90).
    const inParts = lines => errorsAfter(releases => { Object.assign(releases, {gaps: ['Census Bureau (homes, trade)'], notes: [releases.notes[0], ...lines]}); }, 'partial');
    const [homes, trade] = ['Due on Dec 8: Census Bureau (homes).', 'Due on Dec 9: Census Bureau (trade).'];
    for (const lines of [[homes, trade], ['Not read: Census Bureau (homes, trade).']]) assert.equal(inParts(lines), '', lines.join(' '));
    for (const lines of [[homes], [trade], [homes, 'Due on Dec 9: another publisher (trade).'], ['Not read: Census Bureau.']]) assert.match(inParts(lines), /officialReleases\.gaps: must be named/, lines.join(' '));
    // Nobody settled, and one release found all the same: its publisher's other statistic is the gap.
    assert.equal(errorsAfter(releases => { releases.checked = []; releases.gaps = ['BEA']; releases.notes = ['Not read: BEA.']; }, 'delivered'), '');
    assert.match(errorsAfter(releases => { releases.code = '429'; }, 'partial'), /officialReleases\.code/);
    assert.match(errorsAfter(releases => { releases.items = 'none'; }, 'quiet'), /officialReleases\.items/);
    for (const [field, value] of [['published', 'soon'], ['from', ''], ['url', 'javascript:alert(1)'], ['period', ''], ['text', null], ['extra', 1]]) {
      assert.match(errorsAfter(releases => { releases.items[0][field] = value; }, 'delivered'), new RegExp(String.raw`items\[0\]\.${field}`), field);
    }
    assert.equal(errorsAfter(releases => { Object.assign(releases.items[0], {period: null, url: null, published: '2026-09-09'}); }, 'delivered'), '');
    for (const [field, value] of [['since', 'yesterday'], ['shown', {'GDP|x': 'yesterday'}], ['months', {Unemployment: 'August'}], ['shown', []]]) {
      assert.match(errorsAfter(releases => { releases.memory[field] = value; }, 'quiet'), new RegExp(String.raw`memory\.${field}`), field);
    }
    assert.equal(errorsAfter(releases => { releases.memory.shown = {'GDP|x': null}; }, 'quiet'), '', 'older than the list, so no brief listed it');
    assert.match(errorsAfter(releases => { releases.memory = null; }, 'quiet'), /officialReleases\.memory/);
    assert.match(errorsAfter((_, copy) => { copy.officialReleases = null; }, 'quiet'), /officialReleases/);
  }
  // Only a brief of official figures says why one of its figures waits, and what the briefs of the last days left open.
  assert.deepEqual([lists.partial.officialReleases.checked, lists.partial.officialReleases.gaps, lists.partial.officialReleases.pending], [['Federal Reserve', 'BEA (personal income)', 'BLS'], ['BEA (GDP)', 'Census Bureau'], {gdp: 'unread'}]);
  const alone = (change, status = 'partial') => {
    const copy = structuredClone(lists[status]);
    change(copy.officialReleases);
    return contractErrors('US', copy).join(' ');
  };
  assert.equal(alone(releases => { releases.pending = {gdp: 'older'}; }), '');
  for (const pending of [undefined, null, [], {gdp: 'late'}, {gdp: ''}]) assert.match(alone(releases => { releases.pending = pending; }), /officialReleases\.pending/, JSON.stringify(pending));
  for (const days of [undefined, null, {soon: []}, {[RUN]: 'BEA'}, {[RUN]: ['']}, {[RUN]: Array(21).fill('BEA')}]) assert.match(alone(releases => { releases.memory.days = days; }), /officialReleases\.memory\.days/, JSON.stringify(days));
  assert.match(FORMATS[1][1]('US', {...withAi, officialReleases: lists.quiet.officialReleases}).join(' '), /officialReleases\.pending: unexpected field.*memory\.days: unexpected field.*memory\.plans: unexpected field.*memory\.newest: unexpected field/);
  // The labour department names no hour. Those briefs gave the planned one as the time of its release.
  const labor = releases => { Object.assign(releases.items[0], {publisher: 'BLS', from: 'BLS, Sep 10', published: '2026-09-10T12:30:00.000Z'}); };
  assert.match(alone(labor, 'delivered'), /items\[0\]\.published: must be null/);
  const planned = earlier(lists.delivered);
  labor(planned.officialReleases);
  assert.deepEqual(FORMATS[1][1]('US', planned), []);
  // A lost time is written as one only since then.
  const lost = releases => { releases.memory.shown = {'GDP|x': 'before ' + RUN}; };
  assert.equal(alone(lost), '');
  const old = earlier(lists.quiet);
  lost(old.officialReleases);
  assert.match(FORMATS[1][1]('US', old).join(' '), /officialReleases\.memory\.shown: holds an invalid entry/);
  // A brief of official figures always has the list. Those published before W77 name their news feed, and those before
  // W76 name nothing: both stay valid.
  assert.match(contractErrors('US', {...lists.quiet, officialReleases: undefined}).join(' '), /officialReleases/);
  const older = change => {
    const copy = {...structuredClone(withAi), news: []};
    change(copy);
    return validateDashboardData(copy, {edition: 'US', now: NOW}).errors.join(' ');
  };
  assert.equal(older(() => {}), '');
  assert.equal(older(copy => { copy.newsCoverage = {source: 'MarketWatch', status: 'failed'}; }), '');
  assert.match(older(copy => { copy.newsCoverage = {source: 'MarketWatch', status: 'failed'}; copy.sources.push('MarketWatch'); }), /sources/);
});

test('the dashboard keeps the older briefs\' own words: headlines from a feed, or why there are none', () => {
  const headline = [{title: 'A headline', url: 'https://example.com/a', factKey: 'headline_1'}];
  const card = (news, newsCoverage, more = {}) => newsPresentation({edition: 'CN', schemaVersion: 2, news, newsCoverage, ...more});
  const title = 'Headlines fetched for this brief', none = {title, items: [], notes: [], alert: ''};
  const shown = {title, items: [{key: 'headline_1', text: 'A headline', url: 'https://example.com/a'}], notes: [], alert: '',
    hint: 'Each title was fetched for this edition and may be cited by the AI, which has not read the articles. Publication dates were not captured.'};
  assert.deepEqual(card(headline), shown);
  assert.deepEqual(card(headline, {source: 'Google News', status: 'delivered'}), shown);
  // Before schema 2 a headline had no key of its own: its place in the list was its number.
  assert.equal(card([{title: 'Old', url: null}], undefined, {schemaVersion: undefined}).items[0].key, 'headline_1');
  const failed = 'Google News could not be read for this brief, so it has no headlines.';
  assert.deepEqual(card([], {source: 'Google News', status: 'failed'}), {...none, hint: failed, alert: failed});
  assert.deepEqual(card([], {source: 'Google News', status: 'empty'}), {...none, hint: 'Google News answered, but listed no headlines for this brief.'});
  assert.deepEqual(card([], {source: 'Google News', status: 'filtered'}), {...none, hint: 'Google News answered, but none of its entries could be used, so this brief has no headlines.'});
  for (const coverage of [undefined, {source: 'Google News', status: 'unknown'}]) {
    assert.deepEqual(card([], coverage), {...none, hint: 'This brief has no headlines. It does not record whether its news source answered.'});
  }
});

test('while a brief had commentary, the page says that the AI does not use the list, and what an approval covers', () => {
  const officialReleases = {status: 'quiet', items: [], notes: []}, hint = schemaVersion => newsPresentation({edition: 'US', schemaVersion, officialReleases}).hint;
  assert.equal(hint(2), hint(3) + ' The AI commentary does not use this list.');
  const approved = {stale: false, legacy: false, approved: true}, claims = {analysis: {claims: [{}]}};
  assert.match(verificationPresentation(claims, approved).message, /interpretations remain AI-generated\. Headline citations confirm an available headline/);
  assert.match(verificationPresentation({...claims, officialReleases: {}}, approved).message, /interpretations remain AI-generated\.$/);
});

test('the page has a place for the title, the hint and the lines', () => {
  const html = readFileSync('docs/index.html', 'utf8'), app = readFileSync('docs/app.js', 'utf8');
  assert.match(html, /<span class="news-title">Selected official releases<\/span><\/h2>\s+<p class="hint"><\/p>\s+<ol class="news-list"><\/ol>/);
  for (const part of ['.news-title', '.hint', '.news-list']) assert.ok(app.includes("section.querySelector('" + part + "')"), part);
  assert.equal(app.split("renderNews(node.querySelector('.news-section'), newsPresentation(data))").length - 1, 2, 'in both formats');
});
