// The Telegram post (W80): the brief's sections, the releases and the credits. Every text is escaped here, where it
// enters the message.
function MP_COMPOSE(EDITION, {$input, $getWorkflowStaticData, Date: RuntimeDate, console}) {
  const now = new RuntimeDate(), {figures, releases, health} = MP_BRIEF.readRun($input.all());
  const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const italic = text => '<i>' + esc(text) + '</i>';
  function linked(url, label) {
    const href = MP_BRIEF.httpUrl(url);
    return href ? '<a href="' + esc(href) + '">' + esc(label) + '</a>' : esc(label);
  }
  // Telegram's 4096 limit counts a message after its HTML is parsed: tags take no room, and an escaped character counts
  // once. JavaScript counts UTF-16 code units, which errs on the safe side.
  function telegramLength(html) {
    let text = '', inTag = false;
    for (const ch of html) {
      if (inTag) inTag = ch !== '>';
      else if (ch === '<') inTag = true;
      else text += ch;
    }
    return text.replaceAll(/&(?:amp|lt|gt);/g, '_').length;
  }

  // ---- Notices: what is missing, in the words the dashboard uses ----
  const missing = esc(health.missing.join(', '));
  const NOTICES = {
    OUTAGE: '🚨 <b>DATA OUTAGE</b> - most sources could not be read for this brief' + (missing && ': ' + missing) + '.',
    DEGRADED: '⚠️ <b>PARTIAL DATA</b> - not available for this brief: ' + missing + '.',
  };
  const unread = !releases || releases.status === 'failed';
  const notices = [NOTICES[health.status], unread && '⚠️ <b>RELEASES UNAVAILABLE</b> - the official publishers could not be read for this brief.'].filter(Boolean);

  // ---- Sections ----
  const arrow = change => ({'+': '▲ ', '-': '▼ '}[change[0]] ?? '• ');
  const cell = ({label, value, change}) => esc(label) + ' <code>' + esc(value) + '</code>' + (change ? ' ' + arrow(change) + esc(change) : '');
  const bracket = (note, shared = '') => (note ? ' ' + italic('(' + shared + note + ')') : '');
  const oneLineEach = rows => rows.map(row => cell(row) + bracket(row.note) + (row.text ? '\n' + italic(row.text) : '')).join('\n');
  // Rates and the economy run on in one paragraph. Neighbours with the same note share it: "(both Nov)", "(all Dec 28)".
  function inOneParagraph(rows) {
    const groups = [];
    for (const row of rows) {
      const group = groups.at(-1);
      if (group?.note === row.note) group.cells.push(cell(row)); else groups.push({note: row.note, cells: [cell(row)]});
    }
    return groups.map(({note, cells}) => cells.join(' · ') + bracket(note, {1: '', 2: 'both '}[cells.length] ?? 'all ')).join(' · ');
  }
  const linkLine = ({lead, items}) => esc(lead) + ': ' + items.map(({name, of, url}) => (of ? esc(of) + ' (' + linked(url, name) + ')' : linked(url, name))).join(' · ');
  function sectionText({id, icon, title, day, value, rows, links, text, ask}) {
    const lines = [icon + ' <b>' + esc(title.toUpperCase()) + '</b>' + (day ? ' · ' + italic(day) : '')];
    if (rows) lines.push(['rates', 'economy'].includes(id) ? inOneParagraph(rows) : oneLineEach(rows));
    if (links) lines.push(...links.map(linkLine));
    const figure = value ? '<code>' + esc(value) + '</code> ' : '';
    if (text) lines.push(rows ? italic(text) : figure + esc(text));
    if (ask) lines.push(italic(ask));
    return lines.join('\n');
  }

  // ---- Official releases since the last brief (W77) ----
  // The first three stand with the publisher's sentence, the others with their name and period, and so do all of them in
  // a post that is too long. Every line keeps its publisher, its date and any remark on it.
  function releaseLine({name, period, from, text, url}, inFull) {
    return '• ' + (inFull ? esc(text.replaceAll(/\s+/g, ' ')) + ' ' + linked(url, from) : linked(url, [name, period].filter(Boolean).join(', ')) + ' · ' + esc(from));
  }
  const releaseTitle = '📢 <b>OFFICIAL RELEASES</b> · <i>since the last brief</i>\n';
  const releaseSection = inFull => releaseTitle + [...releases.items.map((item, i) => releaseLine(item, inFull && i < 3)), ...releases.notes.map(italic)].join('\n');
  const releasePointer = () => releaseTitle + releases.items.length + ' in all. They are on the dashboard, each with its link.';

  // ---- The post ----
  const {grades} = MP_BRIEF.stored(EDITION, $getWorkflowStaticData), sections = MP_BRIEF.sections(EDITION, {figures, grades, now});
  const split = sections.findIndex(({id}) => id === 'look'), before = sections.slice(0, split).map(sectionText), after = sections.slice(split).map(sectionText);
  const date = now.toLocaleDateString('en-US', {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'});
  const header = '🏛️ <b>MoatPillar</b> · ' + (EDITION === 'US' ? 'US' : 'China') + ' Daily Brief · <i>' + MP_PHASE.LABEL + '</i>\n' + italic(date);
  const credits = MP_SOURCES.credited(EDITION, {figures, releases, now});
  const footer = ['ℹ️ <b>ABOUT THIS BRIEF</b>',
    credits.length ? '📎 ' + italic(credits.map(({name, note, licence}) => [name, note, licence?.name].filter(Boolean).join(', ')).join(' · ')) : italic('No source could be read for this brief.'),
    ...credits.filter(({statement}) => statement).map(({statement}) => italic(statement)),
    '🔗 ' + linked(MP_LINKS.DASHBOARD, 'Dashboard') + ' · ' + linked(MP_LINKS.REPOSITORY, 'Open source'),
    '<i>Information only, not financial advice.</i>'].join('\n');
  const layout = list => [header, ...notices, ...before, ...(unread ? [] : [list]), ...after, footer].join('\n\n');
  let message = layout(unread ? '' : releaseSection(true));
  // Too long: first the releases give up their sentences, which the dashboard keeps, and then their lines.
  if (telegramLength(message) > 4096) {
    message = layout(releaseSection(false));
    if (telegramLength(message) > 4096) message = layout(releasePointer());
    console.error('[MarketPulse][TG-COMPACT] post shortened to ' + telegramLength(message) + ' characters');
  }
  // Addresses of the buttons under the post; the date is the brief's own, in Malaysia.
  const links = MP_LINKS.forPost(EDITION, new RuntimeDate(now.getTime() + 8 * 3600000).toISOString().slice(0, 10));
  return [{json: {message, timestamp: now.toISOString(), links}}];
}
