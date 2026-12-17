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
// Rules: the current level is the quote's own price, dated by the exchange's own timestamp, and only
// after that session has closed. The base is the close of the immediately preceding session of the
// same exchange (its holiday table below), read from a dated daily series. A missing, empty, repeated
// or out-of-order bar, an undated field, or a gap the table cannot explain makes the change
// unavailable, with the reason. It is never filled from another day or another exchange.
const MP_SESSIONS = (() => {
  // Weekday closures. A year not listed counts as having none, so a real holiday there makes the
  // next change unavailable rather than wrong.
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
  const FINAL_SLACK_MINUTES = 5;   // a closing print stamped just before the bell still counts
  const SETTLE_MINUTES = 15;       // a session counts as closed this long after its scheduled close

  const listed = (table, exchange, isoDay) => ((table[exchange] || {})[isoDay.slice(0, 4)] || []).includes(isoDay.slice(5));
  const weekdayOf = isoDay => new Date(Date.parse(isoDay + 'T12:00:00Z')).getUTCDay();
  const shift = (isoDay, days) => new Date(Date.parse(isoDay + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  // A real calendar day written YYYY-MM-DD; 2026-02-30 is not one.
  const validDay = isoDay => typeof isoDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoDay) &&
    !Number.isNaN(Date.parse(isoDay + 'T12:00:00Z')) && shift(isoDay, 0) === isoDay;
  const isSession = (exchange, isoDay) => validDay(isoDay) && ![0, 6].includes(weekdayOf(isoDay)) && !listed(HOLIDAYS, exchange, isoDay);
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

  // Daily bars of a Yahoo chart, each dated in the exchange's own calendar.
  function yahooBars(result, exchange) {
    const stamps = (result && Array.isArray(result.timestamp)) ? result.timestamp : [];
    const quote = result && result.indicators && Array.isArray(result.indicators.quote) ? result.indicators.quote[0] : null;
    const closes = quote && Array.isArray(quote.close) ? quote.close : [];
    return stamps.map((t, i) => ({date: usableTime(t) ? local(t * 1000, EXCHANGES[exchange].zone).date : null, close: closes[i]}));
  }
  // Daily rows of China Securities Index's index-perf answer. A holiday row repeats the previous
  // session's figures, and the first row can repeat the next session's under the request's start date,
  // so a row counts only on a session of the exchange and only once.
  function csiBars(perf) {
    const rows = (perf && Array.isArray(perf.data) ? perf.data : [])
      .filter(r => r && /^\d{8}$/.test(String(r.tradeDate)))
      .map(r => ({date: String(r.tradeDate).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), close: r.close}))
      .sort((a, b) => a.date.localeCompare(b.date));
    return rows.filter(r => isSession('CN', r.date));
  }

  // The change of `price` (dated by `marketTime`, epoch seconds) against the previous session's close.
  // Returns {ok, change, pct, session, close, prevSession, prevClose, reason}; never throws.
  function pair(args) {
    try { return pairOf(args || {}); } catch (e) {
      return {ok: false, change: 'N/A', pct: null, session: null, close: null, prevSession: null, prevClose: null,
        reason: 'the sessions could not be read (' + String((e && e.message) || e).slice(0, 80) + ')'};
    }
  }
  function pairOf({exchange, price, marketTime, bars, now}) {
    const out = {ok: false, change: 'N/A', pct: null, session: null, close: positive(price) ? price : null, prevSession: null, prevClose: null, reason: ''};
    const spec = EXCHANGES[exchange];
    if (!spec) return {...out, reason: 'unknown exchange'};
    if (!positive(price)) return {...out, reason: 'no current price'};
    if (!usableTime(marketTime)) return {...out, reason: 'the price carries no usable time'};
    const at = local(marketTime * 1000, spec.zone);
    out.session = at.date;
    if (!isSession(exchange, at.date)) return {...out, reason: 'the price is dated ' + at.date + ', not a trading session'};
    const nowLocal = local(now, spec.zone);
    const scheduled = closeMinutes(exchange, at.date);
    if (nowLocal.date < at.date || (nowLocal.date === at.date && nowLocal.minutes < scheduled + SETTLE_MINUTES)) {
      return {...out, reason: 'the ' + at.date + ' session has not closed yet'};
    }
    if (at.minutes < scheduled - FINAL_SLACK_MINUTES) return {...out, reason: 'the price was last updated before the ' + at.date + ' close'};
    const byDate = new Map();
    for (const bar of Array.isArray(bars) ? bars : []) {
      if (!bar || !validDay(bar.date)) continue;
      // An empty bar adds nothing; two different closes for one day leave the day unknown.
      const known = byDate.get(bar.date);
      if (positive(known) && positive(bar.close) && known !== bar.close) return {...out, reason: 'two different bars for ' + bar.date};
      if (!positive(known)) byDate.set(bar.date, bar.close);
    }
    for (const [date, close] of byDate) {
      if (date > at.date && positive(close)) return {...out, reason: 'the series has a newer close (' + date + ') than the price'};
    }
    if (positive(byDate.get(at.date)) && Math.abs(byDate.get(at.date) / price - 1) > 1e-4) {
      return {...out, reason: 'the ' + at.date + ' bar disagrees with the price'};
    }
    const expected = previousSession(exchange, at.date);
    out.prevSession = expected;
    // The latest bar before the price's session, skipping empty bars on days the exchange was closed.
    const earlier = [...byDate.keys()].filter(date => date < at.date).sort().reverse()
      .filter(date => isSession(exchange, date) || positive(byDate.get(date)));
    if (!earlier.length) return {...out, reason: 'no earlier session in the series'};
    if (earlier[0] !== expected) {
      return {...out, reason: earlier[0] < expected ? 'the ' + expected + ' session is missing from the series' : 'a bar on ' + earlier[0] + ', not a trading session'};
    }
    const prevClose = byDate.get(expected);
    if (!positive(prevClose)) return {...out, reason: 'the ' + expected + ' close is empty'};
    // October's guard (W27) still applies: a base below half or above double the price is broken data.
    if (!(prevClose > price / 2 && prevClose < price * 2)) return {...out, reason: 'the ' + expected + ' close is implausible'};
    const pct = (price / prevClose - 1) * 100;
    return {...out, ok: true, pct, prevClose, change: (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%'};
  }

  // Evidence kept with the edition and the suspect flag for an unavailable change.
  const evidence = (result, source) => ({session: result.session, close: result.close, prevSession: result.prevSession,
    prevClose: result.ok ? result.prevClose : null, status: result.ok ? 'ok' : 'unavailable', reason: result.reason, source});
  const flag = (field, result) => ({field, check: 'session', value: 'N/A', bound: 0, reason: String(result.reason || 'not confirmed').slice(0, 160)});

  return {HOLIDAYS, EARLY, EXCHANGES, isSession, previousSession, yahooBars, csiBars, pair, evidence, flag};
})();
