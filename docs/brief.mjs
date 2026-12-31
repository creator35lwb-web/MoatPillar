// A brief's own cards (schema 3, W80). The published file holds its sections in the words of the post. `el` and `row` are
// the page's builders.
const ICONS = {rates: 'i-bank', stress: 'i-thermo', markets: 'i-grid', economy: 'i-economy', background: 'i-clock', look: 'i-eye'};
const SVG = 'http://www.w3.org/2000/svg';

export function linkTo(el, {name, url}) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return el('span', null, name);
  const a = el('a', null, name);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
// "a · b": the parts of a line with the separator the posts use.
const joined = parts => parts.flatMap((part, i) => (i ? [' · ', part] : [part]));

function heading(el, id, title) {
  const h2 = el('h2', 'card-title'), svg = document.createElementNS(SVG, 'svg'), use = document.createElementNS(SVG, 'use');
  h2.id = 'brief-' + id;
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#' + ICONS[id]);
  svg.append(use);
  h2.append(svg, title);
  return h2;
}
function ledger(rows, {el, row}) {
  const table = el('div', 'ledger');
  for (const {label, value, change, note = '', text} of rows) {
    // Without a change of its own, a value and its unit have the whole right side.
    const line = row(label, value, {period: note, change});
    if (text) line.append(el('p', 'row-text', text));
    table.append(line);
  }
  return table;
}
function linkLine({lead, items}, {el}) {
  const p = el('p', 'brief-text', lead + ': ');
  p.append(...joined(items.map(({of, ...item}) => {
    const link = linkTo(el, item);
    if (!of) return link;
    const named = el('span', null, of + ' (');
    named.append(link, ')');
    return named;
  })));
  return p;
}
function cardOf({id, title, day, value, rows, links = [], text, ask}, page) {
  const {el} = page, card = el('section', 'card brief-card');
  card.setAttribute('aria-labelledby', 'brief-' + id);
  card.append(heading(el, id, title));
  if (value) {
    const line = el('p', 'tile-value', value);
    line.append(el('span', 'tile-unit', day));
    card.append(line);
  }
  if (rows) card.append(ledger(rows, page));
  card.append(...links.map(line => linkLine(line, page)));
  if (text) card.append(el('p', rows ? 'hint' : 'brief-text', text));
  if (ask) card.append(el('p', 'wisdom', ask));
  return card;
}

// The figures lead, the releases follow, and then where to look up what the brief may not show. The record has its own
// card further down.
export function renderSections(node, {sections}, page) {
  const grid = node.querySelector('.brief-grid'), news = node.querySelector('.news-section');
  grid.after(news);
  for (const section of sections) {
    if (section.id === 'record') node.querySelector('.record-text').textContent = section.text;
    else if (section.id === 'look') news.after(cardOf(section, page));
    else grid.append(cardOf(section, page));
  }
}

// What each publisher supplied, every figure with a link to its page for it, and the publisher as it asks to be credited:
// its site, the day we read it, its licence, its own sentence.
export function renderCredits(node, credits, {el}) {
  const line = node.querySelector('.sources');
  line.append('Sources · ', ...joined(credits.map(credit => {
    const {supplied, note, licence} = credit, entry = el('span');
    entry.append(...supplied.flatMap((item, i) => (i ? [', ', linkTo(el, item)] : [linkTo(el, item)])), ': ');
    entry.append(linkTo(el, credit), ...(note ? [', ' + note] : []), ...(licence ? [', ', linkTo(el, licence)] : []));
    return entry;
  })));
  line.after(...credits.filter(({statement}) => statement).map(({statement}) => el('p', null, statement)));
}
