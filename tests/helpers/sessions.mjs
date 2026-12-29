import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// The session rules of the fetch nodes (src/n8n/market-sessions.js, W38), loaded from the source file,
// and builders for the dated answers the fetch nodes read: Yahoo daily charts and China Securities
// Index's daily rows.
export const MP_SESSIONS = vm.runInNewContext(readFileSync(new URL('../../src/n8n/market-sessions.js', import.meta.url), 'utf8') + '\nMP_SESSIONS', {Intl, Date});
export const EXCHANGE_OF = {'^GSPC': 'US', '^DJI': 'US', '000300.SS': 'CN', '000001.SS': 'CN', '399001.SZ': 'CN', '^HSI': 'HK'};

const pad = n => String(n).padStart(2, '0');
function wallClock(epochMs, zone) {
  const p = {};
  for (const part of new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(new Date(epochMs))) p[part.type] = part.value;
  return Date.parse(p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second + 'Z');
}
// Epoch seconds of a wall-clock time (HH:MM) on a day of an exchange's own calendar.
export function epochAt(exchange, isoDay, hhmm) {
  const zone = MP_SESSIONS.EXCHANGES[exchange].zone;
  const target = Date.parse(isoDay + 'T' + hhmm + ':00Z');
  let guess = target;
  for (let i = 0; i < 2; i++) guess += target - wallClock(guess, zone);
  return guess / 1000;
}
const localDay = (exchange, epochMs) => new Date(wallClock(epochMs, MP_SESSIONS.EXCHANGES[exchange].zone)).toISOString().slice(0, 10);
const closeHHMM = (exchange, isoDay) => {
  const spec = MP_SESSIONS.EXCHANGES[exchange];
  const early = ((MP_SESSIONS.EARLY[exchange] || {})[isoDay.slice(0, 4)] || []).includes(isoDay.slice(5));
  const minutes = early ? spec.early : spec.close;
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
};
// The time a session's closing quote carries: its scheduled close, early on a shortened day.
export const closeTime = (exchange, isoDay) => epochAt(exchange, isoDay, closeHHMM(exchange, isoDay));
// The last session whose close had settled (15 minutes) at `nowMs`: the session a scheduled run reports.
export function lastClosedSession(exchange, nowMs) {
  const day = localDay(exchange, nowMs);
  const settled = MP_SESSIONS.isSession(exchange, day) && nowMs >= (closeTime(exchange, day) + 15 * 60) * 1000;
  return settled ? day : MP_SESSIONS.previousSession(exchange, day);
}
// `count` consecutive sessions of an exchange ending with `last`, oldest first.
export function sessionsTo(exchange, last, count) {
  const days = [last];
  while (days.length < count) days.unshift(MP_SESSIONS.previousSession(exchange, days[0]));
  return days;
}
// A Yahoo daily chart as Yahoo serves one: bars stamped at the session's opening (09:30 local), a close
// per bar (null while Yahoo has not filled it), and the quote with its own price and time.
export function yahooChart({exchange, bars, price, marketTime, meta = {}}) {
  return {chart: {result: [{
    meta: {regularMarketPrice: price, regularMarketTime: marketTime, ...meta},
    timestamp: bars.map(([day]) => epochAt(exchange, day, '09:30')),
    indicators: {quote: [{close: bars.map(([, close]) => close)}]},
  }]}};
}
// Yahoo's half-hour chart of the yuan for [day, price at 16:00 in Shanghai] pairs, oldest first. The half hours
// around that price hold others, so a rule that reads the wrong one shows; `live` is the running quote at the end.
export function yuanChart(prices, live) {
  const bars = prices.flatMap(([day, price]) => [['15:00', 5.5], ['15:30', price], ['16:00', 7.5], ['21:00', 7.9]]
    .map(([opens, close]) => [epochAt('CN', day, opens), close]));
  if (live) bars.push([live.time, live.price]);
  return {chart: {result: [{
    meta: {regularMarketPrice: live?.price ?? 7.9, regularMarketTime: live?.time, chartPreviousClose: 7.9, previousClose: 7.9},
    timestamp: bars.map(([time]) => time), indicators: {quote: [{close: bars.map(([, close]) => close)}]},
  }]}};
}
// China Securities Index's index-perf answer for [day, close] pairs, oldest first.
export const csiPerf = rows => ({code: '200', data: rows.map(([day, close]) => ({
  tradeDate: day.replaceAll('-', ''), close, peg: 13, tradingVol: 1e9, tradingValue: 4.2e11,
}))});
