// ===== WEEKLY DEEP MVP (2026-07-22) =====
// Deterministic weekly wrap synthesized ONLY from the verdict ledger in staticData.
// No LLM call, no market fetch: every line below restates an already-verified,
// dated record. Fires Sunday 08:00 MYT: both markets have been closed since
// Saturday morning MYT, so the trading week is complete. Window = the 7 days
// ending Saturday, partitioning the calendar into clean Sun-Sat weeks.
const sd = $getWorkflowStaticData('global');
const ledger = sd.mpLedger || {};
const track = sd.mpTrackRecord || {};

// MYT is fixed UTC+8 (no DST) - shift the clock, then read the ISO date.
const MS_DAY = 24 * 3600 * 1000;
const mytNow = new Date(Date.now() + 8 * 3600 * 1000);
const iso = function (dt) { return dt.toISOString().slice(0, 10); };
// Window: the 7 days ENDING YESTERDAY (the completed week, Mon..Sun when fired Monday).
const endISO = iso(new Date(mytNow.getTime() - 1 * MS_DAY));
const startISO = iso(new Date(mytNow.getTime() - 7 * MS_DAY));

const esc = function (s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};
const sentIcon = function (s) {
  const t = String(s || '').toLowerCase();
  if (t.indexOf('bull') !== -1) return '🟢';
  if (t.indexOf('bear') !== -1) return '🔴';
  return '⚪';
};
const dayName = function (isoDate) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(isoDate + 'T00:00:00Z').getUTCDay()];
};
const fmtRange = function (a, b) {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const da = new Date(a + 'T00:00:00Z'), db = new Date(b + 'T00:00:00Z');
  const left = M[da.getUTCMonth()] + ' ' + da.getUTCDate();
  const right = (da.getUTCMonth() === db.getUTCMonth() ? '' : M[db.getUTCMonth()] + ' ') + db.getUTCDate() + ', ' + db.getUTCFullYear();
  return left + '–' + right;
};

const inWindow = function (d) { return d && d >= startISO && d <= endISO; };
const shortDate = function (isoDate) { return MP_PHASE.dateLabel(isoDate).replace(/, \d{4}$/, ''); };
// A figure corrected after publication (W39) is shown with its correction and the original, dated.
// The stored figure and grade stay as published; the correction is restated, never written back.
const movedText = function (edition, t) {
  const fix = MP_CORRECTIONS.forGrade(edition, t);
  if (!fix) return esc(t.actualChange);
  return esc(fix.corrected) + ' <i>(corrected ' + shortDate(fix.correctedOn) + ': first published as ' + esc(fix.published) +
    ', measured from the ' + shortDate(fix.baseUsed) + ' close instead of the ' + shortDate(fix.baseCorrect) + ' close; ' +
    (fix.gradeChanged ? 'the published grade stays on the record, and the corrected figure would grade it differently' : 'the grade is unchanged') + ')</i>';
};
const changeOf = function (edition, t) {
  const fix = MP_CORRECTIONS.forGrade(edition, t);
  return Number.parseFloat(fix ? fix.corrected : t.actualChange);
};

const sections = [];
const editions = [
  { key: 'US', flag: '🇺🇸', index: 'S&amp;P 500' },
  { key: 'CN', flag: '🇨🇳', index: 'CSI 300' },
];
for (const ed of editions) {
  // The beta record only (W25). The window holds the last 30 grades, so the running total is
  // labelled with the call date it starts from, not "all-time".
  const calls = (ledger[ed.key] || []).filter(function (e) { return MP_PHASE.current(e) && inWindow(e.date); });
  const scored = (track[ed.key] || []).filter(function (t) { return MP_PHASE.current(t) && inWindow(t.scoredDate); });
  const record = (track[ed.key] || []).filter(MP_PHASE.current);
  const since = record.length ? MP_PHASE.dateLabel(record[0].priorDate) : '';
  // Flats are excluded from both numerator and denominator - a day the market did not
  // move is not a missed call. Counting them as misses would understate the record as
  // badly as counting them as hits would flatter it.
  const recordDecided = record.filter(function (t) { return t.result === 'hit' || t.result === 'miss'; });
  const recordHits = recordDecided.filter(function (t) { return t.result === 'hit'; }).length;
  const weekDecided = scored.filter(function (t) { return t.result === 'hit' || t.result === 'miss'; });
  const weekHits = weekDecided.filter(function (t) { return t.result === 'hit'; }).length;

  const lines = [];
  lines.push(ed.flag + ' <b>' + ed.key + ' edition</b>');
  if (calls.length === 0 && scored.length === 0) {
    lines.push('No calls on the ' + MP_PHASE.LABEL.toLowerCase() + ' record this week.');
    sections.push(lines.join('\n'));
    continue;
  }
  if (calls.length > 0) {
    lines.push('<u>Calls made (' + calls.length + '):</u>');
    for (const c of calls) {
      const sTxt = c.sentiment ? esc(c.sentiment) : '<i>no verdict recorded</i>';
      lines.push(sentIcon(c.sentiment) + ' ' + dayName(c.date) + ' ' + c.date.slice(5) + ' — ' + sTxt + (c.model ? ' <i>(' + esc(c.model) + ')</i>' : ''));
    }
  }
  if (scored.length > 0) {
    lines.push('<u>Calls scored against ' + ed.index + ':</u>');
    for (const t of scored) {
      const mark = t.result === 'hit' ? '✅ hit' : t.result === 'flat' ? '⚪ too flat to judge' : '❌ miss';
      const gap = t.gapDays && t.gapDays > 1 ? ' (' + t.gapDays + '-day gap)' : '';
      lines.push(mark + ' — ' + dayName(t.priorDate) + ' ' + t.priorDate.slice(5) + ' called ' + esc(t.priorSentiment) + ', market moved ' + movedText(ed.key, t) + gap);
    }
    // Denominators are the DECIDED counts, matching the numerators above. Using the raw
  // totals here would silently count every flat day as a miss.
  var flatWeek = scored.length - weekDecided.length;
  lines.push('Week: <b>' + weekHits + '/' + weekDecided.length + '</b> · Since ' + since + ': <b>' + recordHits + '/' + recordDecided.length + '</b>'
    + (flatWeek ? ' · <i>' + flatWeek + ' day' + (flatWeek === 1 ? '' : 's') + ' too flat to judge</i>' : ''));
  // W4: the base rate on the same judged days, so a call that rarely changes is not flattered.
  const fellOn = function (list) { return list.filter(function (t) { return changeOf(ed.key, t) < 0; }).length; };
  if (recordDecided.length) {
    const recordFell = fellOn(recordDecided) + ' of ' + recordDecided.length;
    lines.push('<i>For comparison, the market fell on ' + (weekDecided.length
      ? fellOn(weekDecided) + ' of ' + weekDecided.length + ' judged days this week and ' + recordFell + ' since ' + since + '.'
      : recordFell + ' judged days since ' + since + '.') + '</i>');
  }
  } else {
    lines.push('No calls came due for scoring this week.');
  }
  sections.push(lines.join('\n'));
}

// Long-term reading (rules ltr.v1): restate the confirmed level and whether it changed this week.
let longTerm = '';
try {
  const lt = sd.mpLongTerm && sd.mpLongTerm.US;
  if (lt && lt.confirmed) {
    const label = MP_LTR.rangeLabel(lt.confirmed.lo, lt.confirmed.hi);
    const moves = (Array.isArray(lt.history) ? lt.history : []).filter(function (h) { return inWindow(h.date); });
    longTerm = '🧭 <b>Long-term reading (US):</b> ' + esc(label) + ' · margin of safety ' + esc(MP_LTR.marginFor(lt.confirmed.hi).toLowerCase()) +
      (moves.length ? ' · <i>changed this week</i>' : ' · <i>unchanged this week (since ' + esc(lt.confirmed.since) + ')</i>');
  }
} catch (_) { longTerm = ''; }

const message = [
  '📅 <b>MoatPillar Weekly — ' + fmtRange(startISO, endISO) + '</b> · <i>' + MP_PHASE.LABEL + '</i>',
  '<i>Every line restates a dated, verified record from the public ledger — including the misses. Nothing is recalled from memory.</i>',
  ...(longTerm ? [longTerm] : []),
  sections.join('\n\n'),
  '📖 Daily digests, sources and the full track record:\n' + MP_LINKS.DASHBOARD,
].join('\n\n');

// URLs for the Dashboard, Feedback and Share buttons under the post.
return [{ json: { message: message, links: MP_LINKS.forPost('weekly', endISO) } }];
