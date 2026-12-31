// Dated index sessions (W38/W39, 2026-12-18). A daily index change is published only when it is
// computed from two dated, final closes of consecutive sessions of the index's own exchange.
//
// Why: the editions took the prior close from fields that carry no date. Yahoo's chartPreviousClose
// on a one-day chart was often the close of two or three sessions earlier for the Shanghai, Shenzhen
// and Hang Seng indices (38 of their 54 changes published from 2026-11-24 to 12-17, 10 with the wrong
// sign), once for the Dow (with the wrong sign) and, through a missing latest bar, once for the
// S&P 500: 40 of 106 in all. The levels were right throughout; only the base was old. A size check
// cannot catch a plausible close from the wrong day, so the base must carry its date and be the
// immediately preceding session.
//
// Rules: the current level is the quote's own price, dated by the exchange's own timestamp. It counts
// only when that timestamp is at or after the session's scheduled close, and only when that session is
// the latest one the exchange has closed at the time of the run (W41: a quote from before the bell is
// not a close, and a correct pair from an older day is not today's change). The base is the close of
// the immediately preceding session of the same exchange (its holiday table below), read from a dated
// daily series. A missing, empty, repeated
// or out-of-order bar, an undated field, or a gap the table cannot explain makes the change
// unavailable, with the reason. It is never filled from another day or another exchange.
const MP_SESSIONS = (() => {
  // Weekday closures. A year without a table has no known sessions: every change touching it is
  // unavailable until the table is added (W41).
  //   US: NYSE, nyse.com/trade/hours-calendars (read 2026-12-18).
  //   CN: Shanghai and Shenzhen. 2026 from the exchanges' notice of 2025-12-22; 2027 from the State
  //       Council's schedule of 2026-11-05 (国办发明电〔2026〕10号), before the exchanges' own notice.
  //   HK: HKEX closes on Hong Kong general holidays, gov.hk/en/about/abouthk/holiday (read 2026-12-18).
  const HOLIDAYS = {
    US: {
      2026: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
      2027: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24'],
    },
    CN: {
      2026: ['01-01', '01-02', '02-16', '02-17', '02-18', '02-19', '02-20', '02-23', '04-06', '05-01', '05-04', '05-05',
        '06-19', '09-25', '10-01', '10-02', '10-05', '10-06', '10-07'],
      2027: ['01-01', '02-05', '02-08', '02-09', '02-10', '02-11', '02-12', '04-05', '05-03', '05-04', '05-05', '06-09',
        '09-15', '10-01', '10-04', '10-05', '10-06', '10-07'],
    },
    HK: {
      2026: ['01-01', '02-17', '02-18', '02-19', '04-03', '04-06', '04-07', '05-01', '05-25', '06-19', '07-01', '10-01', '10-19', '12-25'],
      2027: ['01-01', '02-08', '02-09', '03-26', '03-29', '04-05', '05-13', '06-09', '07-01', '09-16', '10-01', '10-08', '12-27'],
    },
  };
  // Shortened sessions: NYSE closes at 13:00; HKEX has no afternoon session on the eves of the Lunar
  // New Year, Christmas and the New Year.
  const EARLY = {
    US: {2026: ['11-27', '12-24'], 2027: ['11-26']},
    HK: {2026: ['02-16', '12-24', '12-31'], 2027: ['02-05', '12-24', '12-31']},
  };
  const EXCHANGES = {
    US: {zone: 'America/New_York', close: 16 * 60, early: 13 * 60},
    CN: {zone: 'Asia/Shanghai', close: 15 * 60, early: 15 * 60},
    HK: {zone: 'Asia/Hong_Kong', close: 16 * 60, early: 12 * 60},
  };
  const SETTLE_MINUTES = 15;       // a session counts as closed this long after its scheduled close

  const listed = (table, exchange, isoDay) => (table[exchange]?.[isoDay.slice(0, 4)] || []).includes(isoDay.slice(5));
  const weekdayOf = isoDay => new Date(Date.parse(isoDay + 'T12:00:00Z')).getUTCDay();
  const shift = (isoDay, days) => new Date(Date.parse(isoDay + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  // A real calendar day written YYYY-MM-DD; 2026-02-30 is not one.
  const validDay = isoDay => typeof isoDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoDay) &&
    !Number.isNaN(Date.parse(isoDay + 'T12:00:00Z')) && shift(isoDay, 0) === isoDay;
  const covered = (exchange, isoDay) => Array.isArray(HOLIDAYS[exchange]?.[String(isoDay).slice(0, 4)]);
  const isSession = (exchange, isoDay) => validDay(isoDay) && covered(exchange, isoDay) && ![0, 6].includes(weekdayOf(isoDay)) &&
    !listed(HOLIDAYS, exchange, isoDay);
  function previousSession(exchange, isoDay) {
    let day = shift(isoDay, -1);
    for (let i = 0; i < 20 && !isSession(exchange, day); i++) day = shift(day, -1);
    return day;
  }
  const closeMinutes = (exchange, isoDay) => listed(EARLY, exchange, isoDay) ? EXCHANGES[exchange].early : EXCHANGES[exchange].close;
  function local(epochMs, zone) {
    const parts = {};
    for (const p of new Intl.DateTimeFormat('en-US', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(epochMs))) parts[p.type] = p.value;
    return {date: parts.year + '-' + parts.month + '-' + parts.day, minutes: Number(parts.hour) * 60 + Number(parts.minute)};
  }
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const usableTime = seconds => positive(seconds) && seconds < 4102444800;   // epoch seconds before 2100

  // Daily bars of a Yahoo chart, each dated in the exchange's own calendar (or in `zone`, for a series
  // that keeps other days: Bitcoin's run from midnight to midnight UTC).
  function yahooBars(result, exchange, zone = EXCHANGES[exchange].zone) {
    const stamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
    const quotes = result?.indicators?.quote;
    const closes = Array.isArray(quotes) && Array.isArray(quotes[0]?.close) ? quotes[0].close : [];
    return stamps.map((t, i) => ({date: usableTime(t) ? local(t * 1000, zone).date : null, close: closes[i]}));
  }
  // Daily rows of China Securities Index's index-perf answer. A holiday row repeats the previous
  // session's figures, and the first row can repeat the next session's under the request's start date,
  // so a row counts only on a session of the exchange and only once.
  function csiBars(perf) {
    const rows = (Array.isArray(perf?.data) ? perf.data : [])
      .filter(r => /^\d{8}$/.test(String(r?.tradeDate)))
      .map(r => ({date: String(r.tradeDate).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), close: r.close}))
      .sort((a, b) => a.date.localeCompare(b.date));
    return rows.filter(r => isSession('CN', r.date));
  }

  // The change of `price` (dated by `marketTime`, epoch seconds) against the previous session's close.
  // Returns {ok, change, pct, session, close, prevSession, prevClose, reason}; never throws.
  const pair = args => guarded(pairOf, args);
  function guarded(rule, args) {
    try { return rule(args || {}); } catch (e) {
      return {ok: false, change: 'N/A', pct: null, session: null, close: null, prevSession: null, prevClose: null,
        reason: 'the sessions could not be read (' + String(e?.message || e).slice(0, 80) + ')'};
    }
  }
  // The latest session of the exchange that has closed and settled at `now`.
  function latestSettledSession(exchange, now) {
    const nowLocal = local(now, EXCHANGES[exchange].zone);
    const closedToday = isSession(exchange, nowLocal.date) && nowLocal.minutes >= closeMinutes(exchange, nowLocal.date) + SETTLE_MINUTES;
    return closedToday ? nowLocal.date : previousSession(exchange, nowLocal.date);
  }
  // When the session of a quote was due to close, in epoch milliseconds; a quote from before the bell counts with its
  // own time. Closing prints come a little later (15:00:24 in Shanghai, 16:26 in New York), and what was published in
  // between came after the close (W77). Without a dated quote the brief shows no close, and nothing came after it.
  function scheduledClose(exchange, marketTime) {
    if (!usableTime(marketTime)) return Infinity;
    const at = local(marketTime * 1000, EXCHANGES[exchange].zone);
    return (Math.floor(marketTime / 60) - Math.max(0, at.minutes - closeMinutes(exchange, at.date))) * 60000;
  }
  // Why a quote stamped `at` cannot be the final close of the exchange's latest session at `now`, or ''.
  function timingProblem(exchange, at, now) {
    if (!covered(exchange, at.date)) return 'no holiday table for ' + at.date.slice(0, 4);
    if (!isSession(exchange, at.date)) return 'the price is dated ' + at.date + ', not a trading session';
    if (!covered(exchange, local(now, EXCHANGES[exchange].zone).date)) return 'no holiday table for the year of the run';
    const latest = latestSettledSession(exchange, now);
    if (at.date > latest) return 'the ' + at.date + ' session has not closed yet';
    // Every closing print seen in production is stamped at or after the bell (15:00:24 Shanghai,
    // 16:09 Hong Kong, 16:26 or later New York). An earlier stamp is a feed that stopped before the close.
    if (at.minutes < closeMinutes(exchange, at.date)) return 'the price was last updated before the ' + at.date + ' close';
    if (at.date < latest) return 'the price is from ' + at.date + ', and the latest closed session is ' + latest;
    return '';
  }
  // The bars by day. An empty bar adds nothing; two different closes for one day leave the series unusable.
  function barsByDate(bars) {
    const byDate = new Map();
    for (const bar of Array.isArray(bars) ? bars : []) {
      if (!validDay(bar?.date)) continue;
      const known = byDate.get(bar.date);
      if (positive(known) && positive(bar.close) && known !== bar.close) return {byDate, problem: 'two different bars for ' + bar.date};
      if (!positive(known)) byDate.set(bar.date, bar.close);
    }
    return {byDate, problem: ''};
  }
  // Why the series cannot stand beside a quote of `session` at `price`, or ''.
  function seriesProblem(byDate, session, price) {
    for (const [date, close] of byDate) {
      if (date > session && positive(close)) return 'the series has a newer close (' + date + ') than the price';
    }
    const own = byDate.get(session);
    if (positive(own) && Math.abs(own / price - 1) > 1e-4) return 'the ' + session + ' bar disagrees with the price';
    return '';
  }
  // Why the series has no usable close for `expected`, the session before `session`, or ''.
  function baseProblem(exchange, byDate, session, expected, price) {
    // The latest bar before the price's session, skipping empty bars on days the exchange was closed.
    const latest = [...byDate.keys()].filter(date => date < session && (isSession(exchange, date) || positive(byDate.get(date))))
      .sort((a, b) => b.localeCompare(a))[0];
    if (!latest) return 'no earlier session in the series';
    if (latest < expected) return 'the ' + expected + ' session is missing from the series';
    if (latest > expected) return 'a bar on ' + latest + ', not a trading session';
    const prevClose = byDate.get(expected);
    if (!positive(prevClose)) return 'the ' + expected + ' close is empty';
    // October's guard (W27) still applies: a base below half or above double the price is broken data.
    if (!(prevClose > price / 2 && prevClose < price * 2)) return 'the ' + expected + ' close is implausible';
    return '';
  }
  function pairOf({exchange, price, marketTime, bars, now}) {
    const out = {ok: false, change: 'N/A', pct: null, session: null, close: positive(price) ? price : null, prevSession: null, prevClose: null, reason: ''};
    const spec = EXCHANGES[exchange];
    if (!spec) return {...out, reason: 'unknown exchange'};
    if (!positive(price)) return {...out, reason: 'no current price'};
    if (!usableTime(marketTime)) return {...out, reason: 'the price carries no usable time'};
    const at = local(marketTime * 1000, spec.zone);
    out.session = at.date;
    const timing = timingProblem(exchange, at, now);
    if (timing) return {...out, reason: timing};
    const {byDate, problem} = barsByDate(bars);
    const series = problem || seriesProblem(byDate, at.date, price);
    if (series) return {...out, reason: series};
    out.prevSession = previousSession(exchange, at.date);
    if (!isSession(exchange, out.prevSession)) return {...out, prevSession: null, reason: 'no holiday table for the previous session'};
    const base = baseProblem(exchange, byDate, at.date, out.prevSession, price);
    if (base) return {...out, reason: base};
    const prevClose = byDate.get(out.prevSession);
    return {...out, ok: true, prevClose, ...changeOf(price, prevClose)};
  }
  function changeOf(close, prevClose) {
    const pct = (close / prevClose - 1) * 100;
    return {pct, change: (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%'};
  }

  // VIX, gold, oil, the dollar and Bitcoin beside the indices (W69, 2026-12-27). Their quotes run on past
  // the New York close, so a brief that says "prices as of the Thursday close" takes both the level and the
  // change from dated daily closes: the latest closed US session's and the US session's before it, the same
  // two days as the S&P 500. On 2026-12-25 and 12-26 the undated prior close was the same session's own
  // close, and VIX, down 5.48% that day, was published as +0.00%.
  // Bitcoin's day ends at midnight UTC, so no close counts before the session's date has ended there.
  // The guard is wider than the indices' half to double: VIX has more than doubled in a day (2018-02-05).
  const closes = args => guarded(closesOf, args);
  function closesOf({bars, now}) {
    const session = latestSettledSession('US', now);
    const out = {ok: false, change: 'N/A', pct: null, session, close: null, prevSession: null, prevClose: null, reason: ''};
    if (!covered('US', local(now, EXCHANGES.US.zone).date)) return {...out, session: null, reason: 'no holiday table for the year of the run'};
    if (!isSession('US', session)) return {...out, session: null, reason: 'no holiday table for the latest session'};
    if (now < Date.parse(session + 'T00:00:00Z') + 86400000) return {...out, reason: 'the ' + session + ' day has not ended yet'};
    out.prevSession = previousSession('US', session);
    if (!isSession('US', out.prevSession)) return {...out, prevSession: null, reason: 'no holiday table for the previous session'};
    // Only the two days matter: a live bar for today, or an empty one between them, says nothing about either.
    const {byDate, problem} = barsByDate((Array.isArray(bars) ? bars : []).filter(bar => [session, out.prevSession].includes(bar?.date)));
    if (problem) return {...out, reason: problem};
    const close = byDate.get(session), prevClose = byDate.get(out.prevSession);
    if (!positive(close)) return {...out, reason: 'the ' + session + ' close is missing'};
    out.close = close;
    if (!positive(prevClose)) return {...out, reason: 'the ' + out.prevSession + ' close is missing'};
    if (!(prevClose > close / 4 && prevClose < close * 4)) return {...out, reason: 'the ' + out.prevSession + ' close is implausible'};
    return {...out, ok: true, prevClose, ...changeOf(close, prevClose)};
  }

  // Evidence kept with the edition and the suspect flag for an unavailable change.
  const evidence = (result, source) => ({session: result.session, close: result.close, prevSession: result.prevSession,
    prevClose: result.ok ? result.prevClose : null, status: result.ok ? 'ok' : 'unavailable', reason: result.reason, source});
  const flag = (field, result) => ({field, check: 'session', value: 'N/A', bound: 0, reason: String(result.reason || 'not confirmed').slice(0, 160)});

  return {HOLIDAYS, EARLY, EXCHANGES, isSession, previousSession, latestSettledSession, scheduledClose, yahooBars, csiBars, pair, closes, evidence, flag};
})();
