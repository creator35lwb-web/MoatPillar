import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// The rules for dated closes (src/n8n/market-sessions.js, W38), loaded from the source file. Since W80 no step uses them.
export const MP_SESSIONS = vm.runInNewContext(readFileSync(new URL('../../src/n8n/market-sessions.js', import.meta.url), 'utf8') + '\nMP_SESSIONS', {Intl, Date});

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
const closeHHMM = (exchange, isoDay) => {
  const spec = MP_SESSIONS.EXCHANGES[exchange];
  const early = ((MP_SESSIONS.EARLY[exchange] || {})[isoDay.slice(0, 4)] || []).includes(isoDay.slice(5));
  const minutes = early ? spec.early : spec.close;
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
};
// The time a session's closing quote carries: its scheduled close, early on a shortened day.
export const closeTime = (exchange, isoDay) => epochAt(exchange, isoDay, closeHHMM(exchange, isoDay));
// A Yahoo daily chart as Yahoo serves one: bars stamped at the session's opening (09:30 local), a close
// per bar (null while Yahoo has not filled it), and the quote with its own price and time.
export function yahooChart({exchange, bars, price, marketTime, meta = {}}) {
  return {chart: {result: [{
    meta: {regularMarketPrice: price, regularMarketTime: marketTime, ...meta},
    timestamp: bars.map(([day]) => epochAt(exchange, day, '09:30')),
    indicators: {quote: [{close: bars.map(([, close]) => close)}]},
  }]}};
}
