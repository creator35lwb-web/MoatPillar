// What a market fetch read, and what it could not (W80). A brief holds only figures that their publisher lets everyone
// reuse. Each one stands with the day, month, quarter or year it is about: 2026-12-28, 2026-11, 2026-Q3 or 2025.
const TIME_BUDGET_MS = 235000;    // n8n stops a Code node after 300 s, and then all that was read is lost
const RETRY_RESERVE_MS = 20000;   // with less than this left, nothing new is started

// The steps shared by both editions. Failures are loud, so that a missing figure never passes for a quiet day.
// In n8n's log: [MarketPulse][FETCH-FAIL], [MarketPulse][DATA-HEALTH], [MarketPulse][TIME-BUDGET].
function marketFetch(httpRequest) {
  const started = Date.now(), msLeft = () => TIME_BUDGET_MS - (Date.now() - started), hasTime = () => msLeft() > RETRY_RESERVE_MS;
  const health = { status: 'OK', failed: [], missing: [] }, figures = {};
  let expected = 0;
  const text = textReader(retrySourceFetch(httpRequest, {
    msLeft, reserveMs: RETRY_RESERVE_MS, includeNetwork: true,
    logRetry: (attempt, { url }) => console.log('Retry ' + attempt + '/2 (' + Math.round(msLeft() / 1000) + 's budget left): ' + url.slice(0, 60)),
  }));

  function fail(source, error) {
    const code = error?.code || error?.cause?.code || '', msg = String(error?.message || error).slice(0, 180);
    health.failed.push({ source, code, msg });
    console.error('🔴 [MarketPulse][FETCH-FAIL] ' + source + ' :: ' + code + ' ' + msg);
  }
  // One figure, under the name that brief-sections.js has for it when it is missing. `read` gives it, or throws what is
  // wrong with the answer.
  async function figure(key, label, read) {
    expected++;
    try {
      if (!hasTime()) throw new Error('TIME_BUDGET_EXCEEDED: skipped to protect the run');
      figures[key] = await read();
    } catch (e) {
      fail(label, e);
      health.missing.push(label);
    }
  }
  function finish(officialReleases) {
    const missing = health.missing.length;
    if (missing) health.status = missing >= Math.ceil(expected * 0.6) ? 'OUTAGE' : 'DEGRADED';
    health.elapsedMs = Date.now() - started;
    if (msLeft() <= 0) console.error('🟠 [MarketPulse][TIME-BUDGET] exhausted after ' + Math.round(health.elapsedMs / 1000) + 's - some sources were skipped to protect the run');
    if (missing) console.error('🔴 [MarketPulse][DATA-HEALTH] ' + health.status + ' | missing: ' + health.missing.join(', ') + ' | fetch errors: ' + health.failed.length);
    else console.log('✅ [MarketPulse][DATA-HEALTH] OK - all ' + expected + ' figures read');
    return [{ json: { figures, officialReleases, _health: health } }];
  }
  return { figures, text, fail, hasTime, figure, finish, published: (name, label) => publishedFile(name, label, { text, fail }) };
}

// ---- Reading a figure ----
// Tags are removed by scanning once, character by character, so a hostile page cannot slow the run.
function stripTags(html) {
  let out = '', inTag = false;
  for (const ch of String(html)) {
    if (ch === '<') { inTag = true; out += ' '; }
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}
// A plain decimal number, or NaN: Number('') is zero, and a gap is no zero.
const decimal = value => (/^[+-]?\d+(?:\.\d+)?$/.test(String(value ?? '').trim()) ? Number(value) : Number.NaN);
// The number, if it lies where such a figure can lie. Everything else was misread or misprinted.
function usable(value, low, high) {
  const number = decimal(value);
  if (!(number >= low && number <= high)) throw new Error('no usable figure: ' + String(value).slice(0, 40));
  return number;
}

const DAY_MS = 86400000;
const twoDigits = number => String(number).padStart(2, '0');
const isDay = at => /^\d{4}-\d{2}-\d{2}$/.test(at) && !Number.isNaN(Date.parse(at));
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
// "December 10" or "Dec. 10" in the given year, as 2026-12-10.
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayOf(words, year) {
  const [, month, day] = /^([A-Z][a-z]{2})[a-z.]* (\d{1,2})$/.exec(String(words).trim()) ?? [];
  const at = year + '-' + twoDigits(MONTH_NAMES.indexOf(month) + 1) + '-' + twoDigits(day);
  if (!isDay(at)) throw new Error('no date in "' + String(words).slice(0, 40) + '"');
  return at;
}

// The newest of the dated rows and the one before it. A source that stands still for longer than its holidays ever last
// gives no figure, and a day that has not come yet was misread.
function newest(rows, now, maxAge) {
  const today = new Date(now).toISOString().slice(0, 10);
  const [latest, before] = rows.filter(({ at }) => isDay(at) && at <= today).sort((a, b) => b.at.localeCompare(a.at));
  if (!latest) throw new Error('no dated figure in the answer');
  if (daysBetween(latest.at, today) > maxAge) throw new Error('the newest figure is from ' + latest.at);
  return [latest, before];
}
// A level with the one before it. Of two neighbours that lie this far apart one is broken, and nothing says which (W27).
function withBefore(latest, before) {
  if (!before) return { at: latest.at, value: latest.value };
  if (!(before.value > latest.value / 2 && before.value < latest.value * 2)) throw new Error('the figures of ' + before.at + ' and ' + latest.at + ' do not fit together');
  return { at: latest.at, value: latest.value, beforeAt: before.at, before: before.value };
}

// The World Bank's average of a month beside the one before it, from the file that a weekly job of ours keeps
// (scripts/build-monthly-prices.mjs). The bank publishes early in a month for the month before.
const PRICES_FILE = 'monthly-prices.json';
function monthlyAverage(file, name, now) {
  const { at, value, beforeAt, before } = file?.prices?.[name] ?? {}, day = new Date(now);
  const months = month => (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) ? Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 : Number.NaN);
  const age = day.getUTCFullYear() * 12 + day.getUTCMonth() - months(at);
  if (!(age >= 1 && age <= 2)) throw new Error('the newest average is from ' + at);
  if (months(at) - months(beforeAt) !== 1) throw new Error('the month before ' + at + ' is missing');
  return withBefore({ at, value: usable(value, 1, 1e6) }, { at: beforeAt, value: usable(before, 1, 1e6) });
}
