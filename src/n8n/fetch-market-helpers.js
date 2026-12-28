// Shared source-health and RSS parsing for both market editions.
function createMarketHealth() {
  const health = { status: 'OK', failed: [], missing: [] };
  function fail(source, error) {
    const code = (error && (error.code || (error.cause && error.cause.code))) || '';
    const msg = ((error && error.message) || String(error)).slice(0, 180);
    health.failed.push({ source, code, msg });
    console.error('🔴 [MarketPulse][FETCH-FAIL] ' + source + ' :: ' + code + ' ' + msg);
  }
  return { health, fail };
}

function auditMarketHealth(results, health, critical, changeBounds) {
  for (const [label, key] of Object.entries(critical)) {
    const value = results[key];
    if (value === undefined || value === null || value === '' || value === 'N/A') health.missing.push(label);
  }
  if (health.missing.length === 0) health.status = 'OK';
  else if (health.missing.length >= Math.ceil(Object.keys(critical).length * 0.6)) health.status = 'OUTAGE';
  else health.status = 'DEGRADED';

  // Availability and plausibility are separate: flag outliers without removing them.
  for (const field of Object.keys(changeBounds)) {
    const raw = results[field];
    if (raw === undefined || raw === null || raw === 'N/A') continue;
    const number = parseFloat(String(raw).replace('%', ''));
    if (!isNaN(number) && Math.abs(number) > changeBounds[field]) {
      health.suspect = health.suspect || [];
      health.suspect.push({ field, value: raw, bound: changeBounds[field] });
      console.error('🟠 [MarketPulse][DATA-QUALITY] ' + field + ' = ' + raw + ' exceeds plausible ±' + changeBounds[field] + '% - flagged for review, not withheld');
    }
  }
}

function publishMarketHealth(results, health, critical) {
  results._health = health;
  if (health.status !== 'OK') {
    console.error('🔴 [MarketPulse][DATA-HEALTH] ' + health.status + ' | missing: ' + (health.missing.join(', ') || 'none') + ' | fetch errors: ' + health.failed.length);
  } else {
    console.log('✅ [MarketPulse][DATA-HEALTH] OK - all ' + Object.keys(critical).length + ' critical sources populated');
  }
}

// A quote published from two dated closes (W69; the rule is MP_SESSIONS.closes). Gold and oil are futures:
// Yahoo's GC=F and CL=F move on to the next contract, and their daily history changes contract with them.
// On 2026-11-30 the two closes in GC=F read +0.72% across that switch, while the February contract had
// slipped 0.07%. So the contract Yahoo names ("Gold Feb 27") is read under its own symbol (GCG27.CMX),
// and both closes are that contract's. A name that cannot be read gives no figure.
const FUTURES_MONTHS = { Jan: 'F', Feb: 'G', Mar: 'H', Apr: 'J', May: 'K', Jun: 'M', Jul: 'N', Aug: 'Q', Sep: 'U', Oct: 'V', Nov: 'X', Dec: 'Z' };
function futuresContract(name, { root, venue }) {
  const [, month, year] = /\s([A-Z][a-z]{2})\s(\d{2})$/.exec(String(name ?? '')) || [];
  if (!Object.hasOwn(FUTURES_MONTHS, month ?? '')) throw new Error('the contract behind ' + root + '=F could not be read');
  return root + FUTURES_MONTHS[month] + year + '.' + venue;
}
async function publishDatedCloses(quote, { results, health, request, now }) {
  const chart = async (symbol, range) => yahooChartResult(await request(yahooChartRequest(symbol, range)));
  const symbol = quote.future ? futuresContract((await chart(quote.symbol, '1d'))?.meta?.shortName, quote.future) : quote.symbol;
  const dated = MP_SESSIONS.closes({ bars: MP_SESSIONS.yahooBars(await chart(symbol, '1mo'), 'US', quote.zone), now });
  results.indexSessions[quote.namePrice] = MP_SESSIONS.evidence(dated, 'Yahoo Finance ' + symbol + ' daily bars');
  if (dated.close !== null) results[quote.namePrice] = quote.format(dated.close);
  if (dated.ok) { results[quote.nameChange] = dated.change; return; }
  health.suspect = health.suspect || [];
  health.suspect.push(MP_SESSIONS.flag(quote.nameChange, dated));
  console.error('🟠 [MarketPulse][SESSION] ' + quote.nameChange + ' unavailable: ' + dated.reason);
}

// Year-over-year change of a monthly FRED series, from the newest month whose same month a year
// earlier has a value. FRED marks a month that was never published with "." (CPIAUCSL has no
// October 2025: the BLS published no index for it during the 2025 shutdown), and the old fixed
// pair (newest against the 13th) then printed "NaN%". The month shown is the month computed.
// Returns null when no pair exists, so the field stays 'N/A' and the health audit reports it.
function fredYearOverYear(observations) {
  const byDate = new Map();
  for (const o of observations || []) {
    const value = Number.parseFloat(o?.value);
    if (Number.isFinite(value) && /^\d{4}-\d{2}-\d{2}$/.test(String(o.date))) byDate.set(o.date, value);
  }
  // ISO dates order as text; newest first.
  for (const date of [...byDate.keys()].sort((a, b) => b.localeCompare(a))) {
    const prior = (Number(date.slice(0, 4)) - 1) + date.slice(4);
    if (byDate.has(prior) && byDate.get(prior) !== 0) {
      return { value: ((byDate.get(date) - byDate.get(prior)) / byDate.get(prior) * 100).toFixed(2) + '%', date };
    }
  }
  return null;
}

// The brief's CAPE labels. The long-term reading keeps its own fixed bands (long-term-reading.js).
function capeBand(cape) {
  if (cape < 20) return ['Undervalued', '🟢🟢'];
  if (cape < 25) return ['Fair Value', '🟢'];
  if (cape < 30) return ['Slightly Overvalued', '🟡'];
  if (cape < 35) return ['Overvalued', '🟠'];
  return ['Strongly Overvalued', '🔴'];
}

// CAPE backup (W34, 2026-11-29). multpl.com refused every connection from 2026-11-24. CAPE is the
// S&P 500 over its 10-year average real earnings (E10). Robert Shiller publishes E10 monthly in his
// own data file (shillerdata.com); a weekly Action copies the newest month to docs/data/shiller-e10.json
// (scripts/build-shiller-e10.py). Today's index over that E10 is the construction multpl.com uses.
// Returns null when the file is unusable or too old, so the field stays 'N/A' and the audit reports it.
const SHILLER_E10_MAX_AGE_MONTHS = 4;
function shillerCapeFromE10(doc, price, now) {
  if (typeof doc === 'string') {
    try { doc = JSON.parse(doc); } catch { return null; }
  }
  const e10 = Number(doc?.e10);
  const month = String(doc?.month ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isFinite(e10) || e10 <= 0 || !Number.isFinite(price) || price <= 0) return null;
  const age = (now.getUTCFullYear() * 12 + now.getUTCMonth()) - (Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1);
  if (age < 0 || age > SHILLER_E10_MAX_AGE_MONTHS) return null;
  const cape = price / e10;
  if (cape < 5 || cape > 80) return null;
  return { cape, value: cape.toFixed(1), month };
}

// The entries of a news feed, each with its raw title and link.
function feedEntries(rssResponse) {
  const tag = (block, name) => new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>').exec(block)?.[1] || '';
  const blocks = rssResponse.match(/<item>[\s\S]*?<\/item>/g);
  if (blocks) return blocks.map(block => ({ title: tag(block, 'title'), link: tag(block, 'link') }));
  // No usable item blocks: keep the bare titles, without links. The first is the feed's own, and so is the one
  // on its logo: on a quiet day "Google News" itself was printed as a headline (W76).
  const titles = rssResponse.replace(/<image>[\s\S]*?<\/image>/, '').match(/<title>[^<]+<\/title>/g) || [];
  return titles.slice(1).map(title => ({ title, link: '' }));
}

// Reads the headlines, and keeps the outcome so that a brief without news can say why (W76): delivered, empty
// (the feed listed nothing) or filtered (it listed entries, none with a usable title). An answer that is not a
// feed is an error, which the caller records like a refused request.
function populateMarketHeadlines(results, rssResponse, stripAttribution = false) {
  if (typeof rssResponse !== 'string' || !/<(?:rss|feed|rdf:RDF)[\s>]/i.test(rssResponse)) throw new Error('the answer is not a news feed');
  const cleanTitle = title => {
    const cleaned = String(title || '')
      .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
      .replace(/<\/?title>/g, '').trim()
      .replace(/&#x201c;/g, '"').replace(/&#x201d;/g, '"')
      .replace(/&#x2019;/g, "'").replace(/&#x2018;/g, "'")
      .replace(/&#x2014;/g, ' - ').replace(/&#x2013;/g, '-')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#xa0;/g, ' ');
    return stripAttribution ? cleaned.replace(/ - .*$/, '') : cleaned;
  };
  const cleaned = [];
  const links = [];
  const entries = feedEntries(rssResponse);
  for (const entry of entries) {
    if (cleaned.length >= 8) break;
    const title = cleanTitle(entry.title);
    if (title.length > 10) {
      cleaned.push(title);
      const href = entry.link.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
      links.push(/^https?:\/\//.test(href) ? href : null);
    }
  }
  results.newsFeedStatus = entries.length ? 'filtered' : 'empty';
  if (cleaned.length > 0) {
    results.newsFeedStatus = 'delivered';
    results.headlinesList = cleaned;
    results.headlinesLinks = links;
    results.headlinesCount = cleaned.length;
    results.headlines = cleaned.map((title, index) => (index + 1) + '. ' + title).join('\n');
  }
}
