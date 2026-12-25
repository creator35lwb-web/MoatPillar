import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {validAnalysis, pipeline} from './helpers/n8n.mjs';

// The brief describes the market and never tells readers what to do with their money. Every sentence in the
// first two lists closed a published brief between July and December 2026.
const reader = createRequire(import.meta.url)('../src/n8n/reader-instructions.js');

const COMMANDS = [
  'Buy wonderful businesses at sensible prices and hold them for the long run.',
  'Buy only when the price is well below the estimated intrinsic worth of the business.',
  'In volatile environments, prioritize firms with durable competitive advantages and strong cash generation.',
  'When markets are neutral or fearful, look for quality businesses at prices below their long‑term worth.',
  'Prioritize margin of safety and avoid overpaying for growth when technical signals are weak.',
  'Maintain a margin of safety and be patient when valuations appear fair but market momentum is negative.',
  'Invest only when the price offers a substantial margin of safety relative to intrinsic value.',
  'Focus on companies that trade at a valuation below their historical earnings yield while maintaining strong cash generation.',
  'Be fearful when others are greedy, but remain cautious when market valuations offer no discount to intrinsic value.',
  'Price is what you pay, value is what you get, so demand a generous margin of safety before deploying capital into expensive markets.',
  'Price is what you pay, value is what you get, so never confuse market momentum with a margin of safety when overall valuations remain elevated.',
  'Price is what you pay and value is what you get, so maintain discipline when market optimism drives valuations beyond intrinsic worth.',
];
const DESCRIPTIONS = [
  'Price is what you pay, value is what you get.',
  'Price is what you pay; value is what you get, so requiring a clear margin of safety protects capital when markets are expensive.',
  'When the market is fearful, disciplined investors look for quality businesses that can be bought at a discount.',
  'When investors are fearful, quality businesses at reasonable prices become more appealing.',
  'Focusing on durable business franchises with stable cash flows helps preserve capital during sharp thematic downturns.',
  'Patience and focus on underlying earnings power serve disciplined allocators well when prices trade below historical moving averages.',
  'Value investors focus on intrinsic business durability and cash generation rather than reacting to short term market momentum or macroeconomic headlines.',
];
// Sayings put in an investor's mouth. All of them were published; no source was held for any.
const ATTRIBUTED = [
  'Buffett advises to purchase businesses with durable advantages at prices that do not require excessive leverage.',
  'Warren Buffett reminds us to buy wonderful businesses only when their price offers a margin of safety, regardless of short‑term market optimism.',
  'Benjamin Graham observed that the intelligent investor seeks satisfaction in the business results of an enterprise rather than in the shifting moods of Mr Market.',
  'Graham taught that a wide earnings yield relative to bonds provides a margin of safety against valuation risk.',
  'Buffett’s rule to be greedy only when others are fearful applies when the market shows extreme fear.',
];
// Written for the test, not published: a verb that begins like a metric, spacing inside a name, and a saying beside the metric.
const ATTRIBUTED_PROBES = [
  'Buffett measures risk by permanent loss.',
  'Buffett gauges a business by its owner earnings.',
  'Buffett indicators of quality include steady returns.',
  'The Graham ratio of price to value was a guide for patient investors.',
  'Peter  Lynch preferred businesses that are easy to understand.',
  'Howard\nMarks wrote about cycles.',
  'Philip\u00a0Fisher valued patience.',
  'The Buffett Indicator is high, and Buffett waits for better prices.',
];

test('a closing line that commands the reader is recognized, and one that describes is not', () => {
  for (const sentence of COMMANDS) assert.equal(reader.instructs(sentence, true), true, sentence);
  for (const sentence of DESCRIPTIONS) assert.equal(reader.instructs(sentence, true), false, sentence);
});

test('a saying attributed to an investor is recognized; the Buffett Indicator and look-alike names are not', () => {
  for (const sentence of [...ATTRIBUTED, ...ATTRIBUTED_PROBES]) assert.equal(reader.namesInvestor(sentence), true, sentence);
  for (const sentence of [...DESCRIPTIONS, 'The Buffett Indicator sits in its top band.', 'The Buffett‑Indicator stayed high.', 'The Buffett  indicator, near its high, stayed there.',
    'Merrill Lynch cut its view.', 'The index marks a new high.', '', undefined]) assert.equal(reader.namesInvestor(sentence), false, String(sentence));
  assert.equal(reader.instructs('Purchase businesses with durable advantages.', true), true);
  assert.equal(reader.instructs('Purchase orders rose.'), false, 'a description in a claim or a paragraph');
});

test('words that only look like commands are left alone', () => {
  for (const sentence of ['Demand remains weak across sectors.', 'Demand for chips held up.', 'Sell pressure eased into the close.', 'The sell-off deepened.',
    'Sell-offs in chipmakers slowed.', 'Buying interest faded.', 'Buy signals were scarce.', 'Hold-ups in shipping eased.', 'Stay-at-home names rallied.',
    'Be it policy or mood, turnover stayed thin.', 'Never before has breadth narrowed so quickly.', 'As momentum faded, investors sold technology shares.', '', undefined]) {
    assert.equal(reader.instructs(sentence, true), false, String(sentence));
  }
});

test('verbs that can also open a description count only in the closing line', () => {
  const sentence = 'Focus on policy support lifted property shares.';
  assert.equal(reader.instructs(sentence), false, 'kept in a claim or a paragraph');
  assert.equal(reader.instructs(sentence, true), true, 'the closing line is optional, so doubt leaves it out');
  assert.equal(reader.instructs('Avoid property shares.'), true, 'a clear command counts everywhere');
});

for (const edition of ['US', 'CN']) {
  test(`${edition}: a commanding closing line is left out and the rest is published word for word`, () => {
    for (const wisdom of COMMANDS) {
      const analysis = {...validAnalysis(edition), wisdom};
      const run = pipeline(edition, analysis);
      assert.equal(run.data._verification.status, 'PASS', wisdom);
      assert.equal(run.payload.analysis.wisdom, '');
      assert.doesNotMatch(run.message, /💬/);
      assert.equal(run.payload.analysis.interpretation, analysis.interpretation);
      assert.deepEqual(run.payload.analysis.claims.map(claim => claim.text), analysis.claims.map(claim => claim.claim));
      assert.equal(run.state.mpLedger[edition].at(-1).adviceTrimmed, true, 'the ledger records that a sentence was left out');
    }
  });

  test(`${edition}: a describing closing line is still published`, () => {
    const run = pipeline(edition, {...validAnalysis(edition), wisdom: DESCRIPTIONS[4]});
    assert.equal(run.payload.analysis.wisdom, DESCRIPTIONS[4]);
    assert.ok(run.message.includes('💬 <i>' + DESCRIPTIONS[4] + '</i>'));
    assert.equal(run.state.mpLedger[edition].at(-1).adviceTrimmed, undefined);
  });

  test(`${edition}: a closing line that names an investor is left out, and the receipt says why`, () => {
    for (const wisdom of [...ATTRIBUTED, ATTRIBUTED_PROBES[0], ATTRIBUTED_PROBES[4], 'Price is what you pay. Buffett said so. It still holds.']) {
      const analysis = {...validAnalysis(edition), wisdom};
      const run = pipeline(edition, analysis);
      assert.equal(run.data._verification.status, 'PASS', wisdom);
      assert.deepEqual([...run.data._verification.notes], ['ATTRIBUTION_TRIMMED']);
      assert.equal(run.payload.analysis.wisdom, '');
      assert.doesNotMatch(run.message, /💬/);
      assert.equal(run.payload.analysis.interpretation, analysis.interpretation);
      assert.equal(run.state.mpLedger[edition].at(-1).adviceTrimmed, undefined, 'no advice was found, so none is recorded');
    }
  });

  test(`${edition}: a command in the paragraph is left out; one in a claim withholds the commentary`, () => {
    const paragraph = pipeline(edition, {...validAnalysis(edition), interpretation: 'Conditions remain uncertain. Avoid crowded trades. Breadth stayed narrow.'});
    assert.equal(paragraph.payload.analysis.interpretation, 'Conditions remain uncertain. Breadth stayed narrow.');
    const onlyCommands = pipeline(edition, {...validAnalysis(edition), interpretation: 'Stay patient. Seek quality.'});
    assert.deepEqual([...onlyCommands.data._verification.reasonCodes], ['ADVICE_ONLY_TEXT']);
    const claim = validAnalysis(edition);
    claim.claims[0].claim = 'Sell into strength while momentum lasts.';
    const withheld = pipeline(edition, claim);
    assert.deepEqual([...withheld.data._verification.reasonCodes], ['ADVICE_IN_CLAIM']);
    assert.match(withheld.message, /it told readers what to do with their money, which this brief never publishes/);
    assert.equal(withheld.state.mpLedger, undefined, 'a withheld commentary stores no call');
  });
}

test('only the backup analyst gets the extra style points, after the shared contract', () => {
  const workflow = JSON.parse(readFileSync(new URL('../MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json', import.meta.url), 'utf8'));
  const prompt = name => workflow.nodes.find(node => node.name === name).parameters.text;
  const style = readFileSync(new URL('../scripts/analysis-contract-backup.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  for (const name of ['Groq Analyst', 'Groq Analyst1']) {
    assert.ok(prompt(name).endsWith('\n\n' + style), name);
    assert.ok(prompt(name).indexOf('== PUBLICATION CONTRACT v1 ==') < prompt(name).indexOf(style), name);
  }
  for (const name of ['Basic LLM Chain', 'China Market LLM Chain']) assert.ok(!prompt(name).includes('STYLE FOR THE BACKUP ANALYST'), name);
  assert.match(style, /Never write today, tonight, yesterday or tomorrow/);
  // An example is an instruction: the first one named Graham, and the next China brief did too.
  assert.equal(reader.namesInvestor(style), false);
});

test('every prompt asks for a closing line that names no person, no prompt names an investor, and the page does not quote the AI', () => {
  const workflow = JSON.parse(readFileSync(new URL('../MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json', import.meta.url), 'utf8'));
  for (const name of ['Basic LLM Chain', 'China Market LLM Chain', 'Groq Analyst', 'Groq Analyst1']) {
    const prompt = workflow.nodes.find(node => node.name === name).parameters.text;
    assert.match(prompt, /"wisdom": "Describe one value-investing principle relevant to the reported market session in your own words\. Do not name or quote a person, recommend an action, use numbers or imply a forecast\."/, name);
    // A persona is an instruction too. Only the metric's name may stay.
    assert.equal(reader.namesInvestor(prompt), false, name);
  }
  const app = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
  assert.match(app, /wisdom\.textContent = analysis\.wisdom;/);
  assert.doesNotMatch(readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'), /<blockquote/);
});
