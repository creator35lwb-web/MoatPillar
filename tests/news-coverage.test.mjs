import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newsPresentation, verificationPresentation} from '../docs/dashboard-state.mjs';
import {validateDashboardData} from '../.github/scripts/validate-dashboard-data.mjs';
import {briefWith, china, follow, item, listing, refused, releasePage, us} from './helpers/releases.mjs';
import {groundTruth, pipeline, runNode, validAnalysis} from './helpers/n8n.mjs';

// W76 and W77. On 2026-12-28 Google News refused the China edition's request: the brief had no headlines, did not say
// so, and still credited Google News. Since W77 the brief lists selected official releases instead, for readers only.
// Each case below runs the real fetch code, then follows the outcome to the post and the dashboard.
const NOW = Date.parse('2026-09-10T12:05:00Z'), RUN = '2026-09-10T12:00:00.000Z';
const LAST = {generatedAt: '2026-09-09T12:00:00.000Z', officialReleases: {memory: {since: '2026-08-01T12:00:00.000Z', shown: {}, months: {'Consumer prices (CPI)': 'Aug 2026', Unemployment: 'Aug 2026'}}}};
const INCOME = {title: 'Personal Income and Outlays, August 2026', released: 'September 9, 2026', path: '/news/2026/income',
  text: 'Personal income increased $1.0 billion (0.1 percent at a monthly rate) in August, according to estimates released today by the U.S. Bureau of Economic Analysis.'};
const OUTPUT = ['2026-09-10', '2026年8月份规模以上工业增加值增长5.2%', 'output'], OUTPUT_PAGE = {output: releasePage('2026/09/10 10:00', '8月份，规模以上工业增加值同比实际增长5.2%。')};

const fetchUs = request => us({cpi: '2026-08', jobs: '2026-08', previous: LAST, now: RUN, ...request});
const fetchCn = request => china({previous: LAST, now: RUN, ...request});
const CASES = {
  US: {
    delivered: () => fetchUs({income: INCOME}),
    quiet: () => fetchUs({}),
    partial: () => fetchUs({income: refused, feeds: {'Census Bureau': '<!doctype html><title>Before you continue</title>'}}),
    failed: () => fetchUs({gdp: refused, income: refused, feeds: {'Census Bureau': refused, 'Federal Reserve': refused}, cpi: null, jobs: null}),
  },
  CN: {
    delivered: () => fetchCn({rows: [OUTPUT], releases: OUTPUT_PAGE}),
    quiet: () => fetchCn({}),
    partial: () => fetchCn({rows: [['', OUTPUT[1], 'output']]}),
    failed: () => fetchCn({pages: [refused]}),
  },
};
const SECTION = '📢 <b>SELECTED OFFICIAL RELEASES</b> · <i>since the last brief, not read by the AI</i>\n';
const UNAVAILABLE = '⚠️ <b>RELEASES UNAVAILABLE</b> - the official publishers could not be read for this brief.\n\n';
const NOTES = {
  US: {
    quiet: ['None. Checked: Federal Reserve, BEA, Census Bureau, BLS (through FRED).'],
    partial: ['None found. Checked: Federal Reserve, BEA (GDP), BLS (through FRED).', 'Not read: BEA (personal income), Census Bureau.'],
    failed: ['None listed: no publisher could be read.'],
  },
  CN: {
    quiet: ['None. Checked: National Bureau of Statistics.'],
    partial: ['None found. Checked: National Bureau of Statistics.', 'Left out, without a readable date or period: Industrial output.'],
    failed: ['None listed: no publisher could be read.'],
  },
};
const LINE = {
  US: '• Personal income increased $1.0 billion (0.1 percent at a monthly rate) in August. <a href="https://www.bea.gov/news/2026/income">BEA, Sep 9</a>',
  CN: '• Industrial output rose 5.2% from a year earlier in August 2026. <a href="https://www.stats.gov.cn/sj/zxfb/202609/output.html">National Bureau of Statistics, Sep 10</a>',
};
// What the post holds for each outcome. The section stands between the economy and the watchlist.
const post = (edition, status) => {
  if (status === 'failed') return UNAVAILABLE;
  return '\n\n' + SECTION + (status === 'delivered' ? LINE[edition] : NOTES[edition][status].map(note => '<i>' + note + '</i>').join('\n')) + '\n\n👁️ <b>WATCHLIST</b>\n';
};
const contractErrors = (edition, payload) => validateDashboardData(payload, {edition, now: NOW}).errors;
const newsSource = {US: ['U.S. Bureau of Economic Analysis', 'BEA'], CN: ['National Bureau of Statistics of China (www.stats.gov.cn)', 'NBS (www.stats.gov.cn)']};

for (const edition of ['US', 'CN']) {
  for (const status of ['delivered', 'quiet', 'partial', 'failed']) {
    test(`${edition}: "${status}" reaches the post and the dashboard, and nobody is credited without a release`, async () => {
      const fetched = (await CASES[edition][status]()).data;
      const {message, payload} = briefWith(edition, fetched);
      for (const kind of ['delivered', 'quiet', 'partial', 'failed']) assert.equal(message.includes(post(edition, kind)), kind === status, kind + ' in the post');
      assert.equal(message.includes('SELECTED OFFICIAL RELEASES'), status !== 'failed');
      assert.deepEqual(payload.officialReleases, fetched.officialReleases);
      assert.equal(payload.officialReleases.status, status);
      assert.deepEqual([payload.news, payload.newsCoverage], [[], undefined]);
      assert.deepEqual(contractErrors(edition, payload), []);
      const delivered = status === 'delivered', [name, short] = newsSource[edition];
      assert.deepEqual([payload.sources.includes(name), message.slice(message.indexOf('📎')).includes(short)], [delivered, delivered]);
      const shown = newsPresentation(payload);
      assert.equal(shown.title, 'Selected official releases');
      assert.match(shown.hint, /Company news and .*not covered\. The AI commentary does not use this list\.$/);
      assert.deepEqual([shown.items.length, shown.notes, shown.alert], [delivered ? 1 : 0, NOTES[edition][status] ?? [],
        status === 'failed' ? 'The official publishers could not be read for this brief, so it lists no releases.' : '']);
      // The market readings are published whatever happens to the releases.
      assert.match(message, /<b>MARKETS<\/b>/);
      assert.ok(payload.screener.length > 0);
    });
  }

  test(`${edition}: missing readings and missing releases are two separate notices`, async () => {
    const health = {status: 'DEGRADED', missing: ['GDP', 'Unemployment'], suspect: []};
    const both = briefWith(edition, (await CASES[edition].failed()).data, {health});
    assert.ok(both.message.includes('⚠️ <b>PARTIAL DATA</b> - some sources unavailable: GDP, Unemployment.\n\n' + UNAVAILABLE));
    assert.deepEqual(both.payload.health.missing, ['GDP', 'Unemployment'], 'the releases are not counted among the readings');
    const readingsOnly = briefWith(edition, (await CASES[edition].quiet()).data, {health});
    assert.ok(readingsOnly.message.includes('PARTIAL DATA') && !readingsOnly.message.includes('RELEASES UNAVAILABLE'));
  });

  test(`${edition}: the releases change nothing that the AI, the grades or the ledger read`, async () => {
    const [delivered, quiet] = await Promise.all([CASES[edition].delivered(), CASES[edition].quiet()]);
    const others = ({data}) => Object.fromEntries(Object.entries(data).filter(([key]) => !['officialReleases', '_health'].includes(key)));
    assert.deepEqual(others(delivered), others(quiet), 'every other field of the fetch is the same');
    assert.deepEqual([delivered.data.headlines, delivered.data.headlinesList, delivered.data.headlinesCount], ['None. There is no headline key to cite.', [], 0]);
    // The commentary present, absent, and silent after a timeout: the same outcome with releases and without.
    const run = (fetched, analysis) => {
      const state = {}, brief = briefWith(edition, fetched.data, {analysis, state});
      return JSON.parse(JSON.stringify({state, approved: brief.data.approvedAnalysis ?? null, message: brief.message, payload: brief.payload}));
    };
    for (const analysis of [validAnalysis(edition), '', 'timeout of 30000ms exceeded']) {
      const [one, other] = [run(delivered, analysis), run(quiet, analysis)];
      assert.deepEqual([one.state, one.approved], [other.state, other.approved], 'ledger, track record, long-term state and commentary');
      const rest = ({payload}) => ({...payload, officialReleases: null, sources: null});
      assert.deepEqual(rest(one), rest(other));
      const outside = ({message}) => message.replace(/📢[\s\S]*?\n\n/, '').replace(/📎 <i>.*<\/i>/, '');
      assert.equal(outside(one), outside(other));
      assert.ok(one.message.includes(post(edition, 'delivered')), 'the list stands without the commentary');
    }
    // A claim cannot rest on a release: there is no key for one, and an old one is refused.
    for (const key of ['headline_1', 'officialReleases', 'release_1']) {
      const analysis = validAnalysis(edition);
      analysis.claims[0].basedOn.push(key);
      const cited = run(delivered, analysis);
      assert.deepEqual([cited.payload.verification.status, cited.payload.analysis.claims], ['withheld', []], key);
    }
  });

  test(`${edition}: the record goes through the published file into the next brief`, async () => {
    const fetched = await CASES[edition].delivered(), {payload} = briefWith(edition, fetched.data);
    const read = JSON.parse(JSON.stringify(payload));
    // The older release on each publisher's list is on record as well, as one that no brief has listed.
    assert.deepEqual(read.officialReleases.memory.shown, edition === 'US' ? {'Fed policy decision|monetary20260501a': null, 'Personal income and spending|August 2026': RUN}
      : {'Retail sales|January–April 2026': null, 'Industrial output|August 2026': RUN});
    const again = {US: () => fetchUs({income: INCOME, previous: read, now: '2026-09-11T12:00:00Z'}),
      CN: () => fetchCn({rows: [OUTPUT], releases: OUTPUT_PAGE, previous: read, now: '2026-09-11T12:00:00Z'})}[edition];
    assert.equal((await again()).data.officialReleases.status, 'quiet');
  });

  // Six releases: the first three with their sentence, the others in one line, every one with its publisher and date.
  const RELEASES = [...'ABCDEF'].map((letter, i) => ({name: 'Release ' + letter, period: i === 5 ? null : 'August 2026', publisher: 'BEA', from: 'BEA, Sep 9' + (i === 1 ? ' (after the close shown; missed by the last brief)' : ''),
    published: '2026-09-09T12:30:00.000Z', text: 'A long release sentence.', url: 'https://example.gov/' + letter.toLowerCase()}));
  const oneLine = ({name, period, from, url}) => '• <a href="' + url + '">' + name + (period ? ', ' + period : '') + '</a> · ' + from;
  const withReleases = (items, claims, data = {}) => {
    const analysis = validAnalysis(edition);
    analysis.claims = Array.from({length: claims}, () => ({...analysis.claims[0], claim: 'Markets remain uncertain. '.repeat(18)}));
    return pipeline(edition, analysis, {data: {...groundTruth(edition), headlinesList: [], ...data,
      officialReleases: {status: 'delivered', checked: ['BEA'], gaps: ['Census Bureau'], notes: ['Not read: Census Bureau.'], items, memory: LAST.officialReleases.memory}}});
  };
  test(`${edition}: every release keeps its publisher, its date and its remark, however short the post`, () => {
    const long = RELEASES.map(release => ({...release, text: 'A long release sentence. '.repeat(40).trim()}));
    const all = SECTION + RELEASES.map(oneLine).join('\n') + '\n<i>Not read: Census Bureau.</i>\n\n';
    const {message, payload} = withReleases(RELEASES, 1);
    assert.ok(message.includes(SECTION + RELEASES.slice(0, 3).map(({url, from}) => '• A long release sentence. <a href="' + url + '">' + from + '</a>').join('\n') + '\n'
      + RELEASES.slice(3).map(oneLine).join('\n') + '\n<i>Not read: Census Bureau.</i>\n\n'));
    assert.deepEqual(contractErrors(edition, payload), []);
    // Too long: the sentences go first, then the commentary, then most of the readings.
    const first = withReleases(long, 2);
    assert.ok(first.message.includes(all) && !first.message.includes('A long release sentence.'));
    assert.match(first.message, /Markets remain uncertain/, 'the commentary stays whole');
    assert.equal(newsPresentation(first.payload).items[0].text, long[0].text, 'the dashboard keeps the sentences');
    const second = withReleases(long, 6).message;
    assert.ok(second.includes(all));
    assert.match(second, /Detailed commentary omitted/);
    assert.doesNotMatch(second, /Markets remain uncertain|Digest shortened/);
    const stockDetails = Array.from({length: 160}, (_, i) => ({name: 'Company ' + i, symbol: 'C' + i, price: '$100', change: '+0.50%'}));
    const third = withReleases(long, 6, {stockDetails}).message;
    assert.ok(third.includes(all) && third.length <= 4096);
    assert.match(third, /Digest shortened to fit Telegram/);
  });

  test(`${edition}: the digest shortened to fit Telegram keeps the notice`, async () => {
    const stockDetails = Array.from({length: 160}, (_, i) => ({name: 'Company ' + i, symbol: 'C' + i, price: '$100', change: '+0.50%'}));
    const {message} = briefWith(edition, (await CASES[edition].failed()).data, {data: {stockDetails}});
    assert.match(message, /Digest shortened to fit Telegram/);
    assert.ok(message.includes(UNAVAILABLE));
    assert.ok(message.length <= 4096);
  });

  test(`${edition}: the source list names only sources that supplied something`, () => {
    const {payload, message} = pipeline(edition, validAnalysis(edition), {data: {...groundTruth(edition), headlinesList: [], headlinesLinks: []}});
    // The fixture holds index levels, gold, GDP and a watchlist, and nothing else.
    assert.deepEqual(payload.sources, edition === 'US' ? ['FRED', 'Yahoo Finance'] : ['Yahoo Finance', 'China Securities Index Co.', 'World Bank']);
    assert.ok(message.includes('📎 <i>' + (edition === 'US' ? 'FRED · Yahoo Finance' : 'Yahoo Finance · CSI · World Bank') + '</i>'));
    const data = {_health: {status: 'DEGRADED', missing: ['GDP'], suspect: []}, stockDetails: [{name: 'Acme', symbol: 'ACME', price: '$100', change: '+0.50%'}]};
    assert.ok(pipeline(edition, validAnalysis(edition), {data}).message.includes('📎 <i>Yahoo Finance</i>'), 'a watchlist alone credits its source');
  });

  test(`${edition}: when the step breaks or leaves no trace, the brief says so and the next one starts a new record`, async () => {
    const fetch = {US: fetchUs, CN: fetchCn}[edition];
    const {data} = await fetch({edit: code => code.replace('return {gather};', "return {gather: async () => { throw new Error('broken'); }};")});
    assert.deepEqual([data.officialReleases, data._health.failed.at(-1)], [undefined, {source: 'Official releases', code: '', msg: 'broken'}]);
    const broken = briefWith(edition, data);
    assert.ok(broken.message.includes(UNAVAILABLE) && !broken.message.includes('SELECTED OFFICIAL RELEASES'));
    assert.deepEqual([broken.payload.officialReleases.status, broken.payload.officialReleases.memory, contractErrors(edition, broken.payload)], ['failed', null, []]);
    const next = await fetch({previous: broken.payload, now: '2026-09-11T12:00:00Z'});
    assert.ok(next.data.officialReleases.notes.includes('The record of earlier briefs could not be read, so a release may be missing or repeated.'));
  });

  test(`${edition}: with no market reading at all, the notice, the section and the source line agree`, async () => {
    for (const [status, run] of Object.entries(CASES[edition])) {
      const {data} = await run();
      assert.equal(data._health.status, 'OUTAGE');
      const {message, payload} = pipeline(edition, validAnalysis(edition), {data});
      assert.equal(payload, null, 'nothing to publish, so the dashboard keeps the edition before');
      assert.match(message, /DATA OUTAGE/);
      assert.ok(message.includes(post(edition, status)), status);
      const credits = /📎 <i>([^<]*)<\/i>/.exec(message)[1];
      assert.equal(credits.includes(newsSource[edition][1]), status === 'delivered', credits);
      assert.doesNotMatch(message, /No source answered/);
    }
    const nothing = pipeline(edition, validAnalysis(edition), {data: {_health: {status: 'OUTAGE', failed: [{source: 'ALL', code: 'NO_DATA', msg: ''}], missing: ['ALL']}}}).message;
    assert.doesNotMatch(nothing, /RELEASES/, 'when nothing loaded at all, the outage notice stands alone');
    assert.match(nothing, /📎 <i>No usable data for this brief\.<\/i>/);
  });

  test(`${edition}: the step before the AI carries the releases on unchanged`, async () => {
    const {data} = await CASES[edition].delivered();
    const combined = runNode('combine-all-data' + (edition === 'CN' ? '1' : ''), [{json: {...groundTruth(edition), ...data}}], {state: {}})[0].json;
    assert.deepEqual(combined.officialReleases, data.officialReleases);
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

test('US: the labour department\'s releases reach the brief through FRED, which keeps the credit', async () => {
  const {memory} = LAST.officialReleases, previous = {...LAST, officialReleases: {memory: {...memory, months: {...memory.months, 'Consumer prices (CPI)': 'Jul 2026'}}}};
  const {data} = await fetchUs({previous, updated: {CPIAUCSL: '2026-09-10 05:00:00-06', CPIAUCNS: '2026-09-10 05:00:00-06'}});
  const {message, payload} = briefWith('US', data, {data: {cpiValue: data.cpiValue}});
  assert.ok(message.includes('• Consumer prices (CPI): the Aug 2026 figure is out, shown under Economy. <a href="https://www.bls.gov/news.release/cpi.nr0.htm">BLS, updated on FRED Sep 10</a>\n<i>BLS links open the newest release.</i>\n\n'));
  assert.deepEqual(payload.sources, ['FRED', 'Yahoo Finance']);
});

test('China: the source of the CPI figure decides who is credited for it', () => {
  const sources = cpiSource => pipeline('CN', validAnalysis('CN'),
    {data: {...groundTruth('CN'), gdpValue: 'N/A', cpiValue: '+0.9%', cpiSource}}).payload.sources;
  const bureau = 'National Bureau of Statistics of China (www.stats.gov.cn)';
  assert.ok(sources('NBS').includes(bureau) && !sources('NBS').includes('World Bank'));
  assert.ok(sources('World Bank').includes('World Bank') && !sources('World Bank').includes(bureau));
});

test('US: the backup source of CAPE is credited in place of multpl.com', () => {
  const sources = pipeline('US', validAnalysis('US'), {data: {...groundTruth('US'), shillerPE: '42.4', shillerSource: 'Robert Shiller (shillerdata.com)'}}).payload.sources;
  assert.equal(sources.at(-1), 'Robert Shiller (shillerdata.com)');
});

test('a release sentence is text, never markup, and without a page of the publisher\'s neither the post nor the page has its figures', async () => {
  const homes = item({title: 'New Home Sales', at: 'Wed, 09 Sep 2026 10:00:00 EDT', link: 'https://www.census.gov/homes', text: 'Sales of new single-family houses in August 2026 &amp; prices &#8211; up "a lot".<p><br>August 2026: 1.0% Change<br></p>'});
  const {message, payload} = briefWith('US', (await fetchUs({feeds: {'Census Bureau': [homes]}})).data);
  assert.ok(message.includes('• Sales of new single-family houses in August 2026 &amp; prices – up "a lot". <a href="https://www.census.gov/homes">Census Bureau, Sep 9</a>\n'));
  assert.deepEqual([payload.officialReleases.items[0].text, contractErrors('US', payload)], ['Sales of new single-family houses in August 2026 & prices – up "a lot".', []]);
  const named = 'Personal income and spending, August 2026: released. It came without a link to the publisher\'s own page, so its figures are left out.';
  for (const path of ['javascript:alert(1)', 'https://example.org/news/income', '']) {
    const unproven = briefWith('US', (await fetchUs({income: {...INCOME, path}})).data), [shown] = newsPresentation(unproven.payload).items;
    assert.ok(unproven.message.includes('• ' + named + ' BEA, Sep 9\n\n'));
    assert.deepEqual([shown.text, shown.url, contractErrors('US', unproven.payload)], [named, null, []]);
    assert.doesNotMatch(unproven.message + JSON.stringify(unproven.payload), /\$1\.0 billion|example\.org|javascript/);
    assert.match(newsPresentation(unproven.payload).hint, /with a link where the publisher gives one/, 'no link is promised');
  }
});

test('the data contract refuses a list that contradicts itself', async () => {
  const errorsAfter = (change, base) => {
    const copy = structuredClone(base);
    change(copy.officialReleases, copy);
    return contractErrors('US', copy).join(' ');
  };
  const brief = async status => briefWith('US', (await CASES.US[status]()).data).payload;
  const [delivered, quiet, partial, failed] = await Promise.all(['delivered', 'quiet', 'partial', 'failed'].map(brief));
  for (const [base, wrong] of [[delivered, ['quiet', 'partial', 'failed', 'empty']], [quiet, ['delivered', 'partial', 'failed']], [partial, ['delivered', 'quiet', 'failed']], [failed, ['delivered', 'quiet', 'partial']]]) {
    for (const status of wrong) assert.match(errorsAfter(releases => { releases.status = status; }, base), /officialReleases\.status/, base.officialReleases.status + ' as ' + status);
  }
  assert.match(errorsAfter(releases => { releases.notes = []; }, quiet), /officialReleases\.status/);
  // Who was not settled is a list of its own, and the lines under the releases name it (W89).
  assert.deepEqual([partial.officialReleases.checked, partial.officialReleases.gaps], [['Federal Reserve', 'BEA (GDP)', 'BLS (through FRED)'], ['BEA (personal income)', 'Census Bureau']]);
  assert.match(errorsAfter(releases => { delete releases.gaps; }, quiet), /officialReleases\.gaps: required/);
  assert.match(errorsAfter(releases => { releases.gaps = 'BEA'; }, quiet), /officialReleases\.gaps/);
  assert.match(errorsAfter(releases => { releases.gaps = ['Census Bureau']; }, quiet), /officialReleases\.status.*officialReleases\.gaps/, 'no quiet day with a gap');
  for (const base of [delivered, partial]) {
    assert.match(errorsAfter(releases => { releases.gaps = ['Census Bureau']; releases.notes = releases.notes.filter(note => !note.includes('Census')); releases.notes.push('One more line.'); }, base), /officialReleases\.gaps: must be named/, 'a gap that no line names');
    assert.match(errorsAfter(releases => { releases.gaps = [releases.checked[0]]; releases.notes.push('Not read: ' + releases.checked[0] + '.'); }, base), /officialReleases\.gaps: names a publisher that was settled/);
  }
  // Nobody settled, and one release found all the same: its publisher's other statistic is the gap.
  assert.equal(errorsAfter(releases => { releases.checked = []; releases.gaps = ['BEA']; releases.notes = ['Not read: BEA.']; }, delivered), '');
  for (const base of [delivered, partial]) assert.match(errorsAfter(releases => { releases.checked = []; releases.gaps = []; }, base), /officialReleases\.status/, 'nobody read, and nobody missing');
  assert.match(errorsAfter(releases => { releases.code = '429'; }, partial), /officialReleases\.code/);
  assert.match(errorsAfter(releases => { releases.items = 'none'; }, quiet), /officialReleases\.items/);
  for (const [field, value] of [['published', 'soon'], ['from', ''], ['url', 'javascript:alert(1)'], ['period', ''], ['text', null], ['extra', 1]]) {
    assert.match(errorsAfter(releases => { releases.items[0][field] = value; }, delivered), new RegExp('items\\[0\\]\\.' + field), field);
  }
  assert.equal(errorsAfter(releases => { Object.assign(releases.items[0], {period: null, url: null, published: '2026-09-09'}); }, delivered), '');
  for (const [field, value] of [['since', 'yesterday'], ['shown', {'GDP|x': 'yesterday'}], ['months', {Unemployment: 'August'}], ['shown', []]]) {
    assert.match(errorsAfter(releases => { releases.memory[field] = value; }, quiet), new RegExp('memory\\.' + field), field);
  }
  assert.equal(errorsAfter(releases => { releases.memory.shown = {'GDP|x': null}; }, quiet), '', 'older than the list, so no brief listed it');
  assert.match(errorsAfter(releases => { releases.memory = null; }, quiet), /officialReleases\.memory/);
  assert.match(errorsAfter((_, copy) => { copy.officialReleases = null; }, quiet), /officialReleases/);
  // Briefs published before W77 name their news feed, and those before W76 name nothing. Both stay valid.
  const older = change => errorsAfter((_, copy) => { delete copy.officialReleases; change(copy); }, quiet);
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

test('the page says what an approval covers, with headlines and without', () => {
  const approved = {stale: false, legacy: false, approved: true}, claims = {analysis: {claims: [{}]}};
  assert.match(verificationPresentation(claims, approved).message, /interpretations remain AI-generated\. Headline citations confirm an available headline/);
  assert.match(verificationPresentation({...claims, officialReleases: {}}, approved).message, /interpretations remain AI-generated\.$/);
});

test('the page has a place for the title, the hint and the lines', () => {
  const html = readFileSync('docs/index.html', 'utf8'), app = readFileSync('docs/app.js', 'utf8');
  assert.match(html, /<span class="news-title">Selected official releases<\/span><\/h2>\s+<p class="hint"><\/p>\s+<ol class="news-list"><\/ol>/);
  for (const part of ['.news-title', '.hint', '.news-list']) assert.ok(app.includes("section.querySelector('" + part + "')"), part);
  assert.ok(app.includes("renderNews(node.querySelector('.news-section'), newsPresentation(data))"));
});
