// Sentences that say where prices go next (2026-12-28). The brief describes what the dated evidence shows and
// never forecasts, also not as a possibility. "…the near term environment is supportive of continued modest upside"
// closed the paragraph of the US brief of 2026-12-25. The prompts ask the models to omit such statements; this rule
// leaves out the ones that come back anyway.
//
// It looks for the shape of a forecast about prices, so each pattern needs a forward-looking word AND a price move.
// "The index rose in the latest session", "little room for error" and "inflation is expected to ease" all stay:
// they describe, or they are not about prices. Patterns were tuned on the 144 commentaries published from July
// to December 2026. A forecast worded in a way they don't list can still pass.
//
// Text is never reworded. A sentence is kept as written or left out. A claim goes out whole, together with its
// evidence; when too little is left to support the short-term view, the commentary is withheld.
const MP_FORECAST = (() => {
  const MARKET = new Set(['market', 'markets', 'equity', 'equities', 'stock', 'stocks', 'share', 'shares', 'index', 'indexes', 'indices',
    'benchmark', 'benchmarks', 'price', 'prices', 'rally', 'rallies', 'rebound', 'rebounds', 'chipmaker', 'chipmakers', 'upside', 'downside']);
  const SWING = '(?:upside|downside|gains|losses|advances?|declines?|drops?|falls?|rall(?:y|ies)|rebounds?|recover(?:y|ies)|bounce|breakout|pullbacks?|corrections?|downturns?|sell-?offs?|crash)';
  const TREND = '(?:upside|downside|gains|losses|advances?|declines?|rall(?:y|ies)|rebounds?|recovery|weakness|strength|momentum|pressure|sell-?offs?)';
  const MORE = 'continued|further|additional|more';
  const MOVE = '(?:rise|climb|gain|advance|rally|rebound|recover|bounce|extend|increase|fall|drop|decline|slip|slide|retreat|weaken|strengthen|correct|crash|lift|buoy|boost|weigh|pressure|push|pull|drag|continue|persist|stabili[sz]e|outperform|underperform|impact|affect|hurt|hit|lead to|come under)';
  const upTo = count => String.raw`(?:[\w'-]+,?\s+){0,${count}}`;
  const say = (source, flags = 'i') => new RegExp(String.raw`\b${source}\b`, flags);
  const PATTERNS = [
    // "stocks could fall", "is expected to lift stocks". Lower case only, so that the month of May is not a verb.
    say(String.raw`(?:will|would|could|may|might|(?:likely|unlikely|expected|set|poised|due|bound) to)\s+${upTo(2)}${MOVE}`, ''),
    // "expect equities to extend their gains"
    say(String.raw`(?:expect|anticipate|predict|forecast|foresee)(?:s|ed|d|ing)?\s+${upTo(4)}to\s+${MOVE}`),
    // "limited upside", "further downside"; not "downside risk", which describes
    say(String.raw`(?:limited|little|potential|${MORE})\s+${upTo(2)}(?:upside|downside)(?!\s+(?:momentum|pressure|protection|risks?|support|volatility))`),
    // "a potential downturn", "the potential for a correction"
    say(String.raw`(?:potential|possible|likely|imminent|looming)\s+(?:for\s+)?${upTo(2)}${SWING}`),
    // "suggesting continued weakness", "supportive of further gains"
    say(String.raw`(?:suggest|signal|indicat|impl|point|support|favou?r|hint|foreshadow|herald)\w*\s+${upTo(3)}(?:${MORE}),?\s+${upTo(2)}${TREND}`),
    // "room for gains", "poised for a rebound"
    say(String.raw`(?:room|scope|set|poised|primed|positioned|ready)\s+for\s+${upTo(4)}${TREND}`),
    // "further gains are likely"
    say(String.raw`(?:${MORE})\s+${upTo(2)}${TREND}\s+(?:is|are|looks?|seems?|remains?|appears?)\s+${upTo(1)}(?:likely|possible|probable|expected)`),
    // "the outlook for equities is bright"
    say(String.raw`outlook for\s+${upTo(3)}(?:markets?|equities|stocks|shares|prices|benchmarks?|indices|indexes)`),
  ];
  const plain = text => text.replaceAll(/[\u2010-\u2015]/g, '-').replaceAll('’', "'").replaceAll(/\s+/g, ' ');
  const predicts = sentence => {
    if (typeof sentence !== 'string') return false;
    const text = plain(sentence);
    return text.toLowerCase().split(/[^a-z]+/).some(word => MARKET.has(word)) && PATTERNS.some(pattern => pattern.test(text));
  };

  const keepDescriptions = text => {
    const sentences = text.split(/(?<=[.!?])\s+/);
    const kept = sentences.filter(sentence => !predicts(sentence));
    return {text: kept.join(' ').trim(), trimmed: kept.length !== sentences.length};
  };
  // The view needs two claims, as the prompt asks, and one that points its way if it had one before.
  const supports = (claims, sentiment) => claims.some(claim =>
    claim.direction === (sentiment.includes('Bullish') ? 'supports_bullish' : 'supports_bearish'));
  const stillStands = (kept, analysis) => kept.length >= 2 &&
    (analysis.sentiment === 'Neutral' || !supports(analysis.claims, analysis.sentiment) || supports(kept, analysis.sentiment));

  // Same result shape as MP_READER.apply, which runs first.
  function apply(analysis) {
    const claims = analysis.claims.filter(claim => !predicts(claim.claim));
    const interpretation = keepDescriptions(analysis.interpretation), wisdom = keepDescriptions(analysis.wisdom);
    const dropped = claims.length !== analysis.claims.length;
    const reasonCodes = [];
    if (dropped && !stillStands(claims, analysis)) reasonCodes.push('FORECAST_IN_CLAIM');
    if (!interpretation.text) reasonCodes.push('FORECAST_ONLY_TEXT');
    return {
      reasonCodes,
      notes: dropped || interpretation.trimmed || wisdom.trimmed ? ['FORECAST_TRIMMED'] : [],
      analysis: reasonCodes.length ? null : {...analysis, claims, interpretation: interpretation.text, wisdom: wisdom.text},
    };
  }
  return {predicts, apply};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_FORECAST;
