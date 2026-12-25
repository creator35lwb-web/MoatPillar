// Sentences that tell the reader what to do (2026-12-23). The brief describes the market and never tells
// readers what to do with their money. analysis-policy.js removes advice that names its audience
// ("investors should", "consider buying"). It has no rule for a bare command, and those reached readers:
// "Buy wonderful businesses at sensible prices and hold them for the long run." closed the US brief of
// 2026-12-21. Every such sentence in the 139 commentaries published up to 2026-12-23 was a closing line,
// and most were written by the backup model.
//
// A command is found by its opening word, so the lists below are words, not patterns:
//   - CLEAR verbs open a command and hardly ever a description. They count in every field.
//   - CLOSING verbs can also open a description ("Focus on policy lifted sentiment"). They count only in
//     the closing line, which is optional: leaving one out costs the reader nothing.
// A closing line that names an investor is left out as well (2026-12-24). We hold no source for such sayings, and
// advice passes inside them: "Buffett advises to purchase businesses with durable advantages…" closed the US
// brief of 2026-12-24. The list of names is short, so an investor who is not on it still passes; the prompts ask for no
// names at all. The Buffett Indicator is a measure we publish, not a saying, and only that full name is exempt:
// "Buffett measures risk by…" is a saying.
// Published text is never reworded. A sentence is kept as written or left out, and a claim that gives an
// instruction withholds the analysis, as advice in a claim already does.
const MP_READER = (() => {
  const CLEAR = new Set(['accumulate', 'avoid', 'be', 'buy', 'choose', 'invest', 'maintain', 'pick', 'prioritise', 'prioritize',
    'remain', 'seek', 'sell', 'stay']);
  const CLEAR_PAIRS = new Set(['do not', "don't", 'insist on', 'look for', 'stick to', 'stick with', 'wait for']);
  const CLOSING = new Set(['acquire', 'consider', 'embrace', 'favor', 'favour', 'hold', 'ignore', 'keep', 'own', 'pay', 'prefer', 'purchase', 'resist']);
  const CLOSING_PAIRS = new Set(['concentrate on', 'demand a', 'demand an', 'demand the', 'focus on', 'look to']);
  // "Sell pressure eased" and "Be it policy or mood" open with the same words and describe.
  const DESCRIBES = new Set(['buy orders', 'buy signals', 'hold ratings', 'sell orders', 'sell pressure', 'sell signals', 'be it', 'be that', 'be they']);
  const ADVERBS = new Set(['always', 'instead', 'just', 'never', 'only', 'simply', 'then']);
  // "Never confuse price with value" commands with any verb; "Never before has it risen so fast" describes.
  const AFTER_NEVER = new Set(['again', 'before', 'did', 'do', 'does', 'had', 'has', 'have', 'in', 'is', 'since', 'was', 'were']);
  // A sentence may set the scene before its command: "When markets are fearful, look for quality businesses."
  const SCENE = new Set(['after', 'amid', 'as', 'at', 'before', 'despite', 'during', 'even', 'for', 'given', 'if', 'in', 'since',
    'through', 'when', 'whenever', 'where', 'while', 'with']);

  const METRIC = /\bbuffett[\s\u2010-\u2015-]+indicator\b/gi;
  const INVESTOR = /\b(?:buffett|graham|munger|bogle|templeton|klarman|dalio|soros|peter lynch|philip fisher|howard marks)\b/i;
  const namesInvestor = text => typeof text === 'string' && INVESTOR.test(text.replaceAll(METRIC, ' ').replaceAll(/\s+/g, ' '));

  const wordsOf = text => text.toLowerCase().replaceAll('’', "'").replaceAll('‑', '-').split(/[^a-z'-]+/).filter(Boolean);
  const opensWithCommand = (clause, closing) => {
    const words = wordsOf(clause);
    if (closing && words.length > 1 && words[0] === 'never' && !AFTER_NEVER.has(words[1])) return true;
    while (words.length && ADVERBS.has(words[0])) words.shift();
    const pair = words.slice(0, 2).join(' ');
    if (!words.length || DESCRIBES.has(pair)) return false;
    if (CLEAR.has(words[0]) || CLEAR_PAIRS.has(words[0]) || CLEAR_PAIRS.has(pair)) return true;
    return closing && (CLOSING.has(words[0]) || CLOSING_PAIRS.has(pair));
  };
  // A command can also follow a statement: "Price is what you pay, so demand a margin of safety."
  const clausesOf = sentence => sentence.split(/[;:—]|, so /).flatMap(part => {
    const comma = part.indexOf(',');
    return comma > 0 && SCENE.has(wordsOf(part)[0]) ? [part, part.slice(comma + 1)] : [part];
  });
  const instructs = (sentence, closing = false) => typeof sentence === 'string' &&
    clausesOf(sentence).some(clause => opensWithCommand(clause, closing));

  const keepDescriptions = (text, closing) => {
    const sentences = text.split(/(?<=[.!?])\s+/);
    const kept = sentences.filter(sentence => !instructs(sentence, closing));
    return {text: kept.join(' ').trim(), trimmed: kept.length !== sentences.length};
  };
  // Same result shape as MP_POLICY.applyEditorialRules, which runs first.
  function apply(analysis) {
    const interpretation = keepDescriptions(analysis.interpretation, false);
    // The whole closing line goes, not one sentence of it: what follows a saying usually leans on it.
    const attributed = namesInvestor(analysis.wisdom);
    const wisdom = attributed ? {text: '', trimmed: false} : keepDescriptions(analysis.wisdom, true);
    const reasonCodes = [];
    if (analysis.claims.some(claim => instructs(claim.claim))) reasonCodes.push('ADVICE_IN_CLAIM');
    if (!interpretation.text) reasonCodes.push('ADVICE_ONLY_TEXT');
    return {
      reasonCodes,
      notes: [...(interpretation.trimmed || wisdom.trimmed ? ['ADVICE_TRIMMED'] : []), ...(attributed ? ['ATTRIBUTION_TRIMMED'] : [])],
      analysis: reasonCodes.length ? null : {...analysis, interpretation: interpretation.text, wisdom: wisdom.text},
    };
  }
  return {instructs, namesInvestor, apply};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_READER;
