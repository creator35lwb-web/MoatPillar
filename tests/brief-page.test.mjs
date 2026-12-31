import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderCredits, renderSections} from '../docs/brief.mjs';
import {directionOf, plainZero} from '../docs/dashboard-state.mjs';
import {runFetch} from './helpers/fetch-node.mjs';
import {writeBrief} from './helpers/n8n.mjs';
import {publishers} from './helpers/publishers.mjs';

// The cards that the page builds from a brief of official figures (W80). A small stand-in for the browser's document
// holds elements and text, and takes no markup: what reaches it as text can be nothing else.
class Element {
  constructor(tag) { Object.assign(this, {tag, parts: [], attributes: {}, dataset: {}}); }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(...parts) { this.parts.push(...parts.map(part => (part instanceof Element ? part : String(part)))); for (const part of parts) if (part instanceof Element) part.parent = this; }
  appendChild(part) { this.append(part); return part; }
  after(...parts) {
    const {parent} = this;
    for (const part of parts) if (part.parent) part.parent.parts = part.parent.parts.filter(other => other !== part);
    parent.parts.splice(parent.parts.indexOf(this) + 1, 0, ...parts);
    for (const part of parts) part.parent = parent;
  }
  set textContent(text) { this.parts = [String(text)]; }
  get textContent() { return this.parts.map(part => part.textContent ?? part).join(''); }
  *all() { yield this; for (const part of this.parts) if (part instanceof Element) yield* part.all(); }
  find(name) { return [...this.all()].filter(({tag, className = ''}) => tag === name || className.split(' ').includes(name)); }
  querySelector(selector) { return this.find(selector.replace('.', ''))[0] ?? null; }
}
globalThis.document = {createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag)};
const APP = readFileSync('docs/app.js', 'utf8').replaceAll('\r\n', '\n'), HTML = readFileSync('docs/index.html', 'utf8');
const [EL, ROW] = ['el', 'row'].map(name => new RegExp('\\n {2}function ' + name + '\\([\\s\\S]*?\\n {2}\\}\\n').exec(APP)[0]);
const page = vm.runInNewContext('(function(){' + EL + ROW + 'return {el: el, row: row};})()', {document, directionOf, plainZero});

// The parts of the template that a brief fills, in their order there.
function pageOf(payload) {
  const node = new Element('body');
  for (const name of ['brief-grid', 'record-text', 'news-section', 'footer']) {
    const part = page.el('div', name);
    if (name === 'footer') part.append(page.el('p', 'sources'));
    node.append(part);
  }
  renderSections(node, payload, page);
  renderCredits(node, payload.credits, page);
  return node;
}
const RUN = {US: Date.parse('2026-12-24T13:00:30Z'), CN: Date.parse('2026-12-28T08:30:30Z')};
const briefOf = async edition => writeBrief(edition, (await runFetch(edition, publishers(edition, RUN[edition]), RUN[edition])).data, {now: new Date(RUN[edition]).toISOString()}).payload;

test('each section is a card, in the order of the brief, with the pages to look things up after the releases', async () => {
  for (const [edition, cards] of Object.entries({US: ['Rates', 'Global financial stress', 'Markets', 'Economy'], CN: ['Rates', 'Markets', 'Economy', 'Annual background']})) {
    const payload = await briefOf(edition), node = pageOf(payload);
    assert.deepEqual(node.querySelector('.brief-grid').find('h2').map(({textContent}) => textContent), cards);
    assert.deepEqual(node.parts.map(({className}) => className), ['brief-grid', 'news-section', 'card brief-card', 'record-text', 'footer']);
    const [, , look] = node.parts, find = id => payload.sections.find(section => section.id === id);
    assert.ok(look.textContent.startsWith('Look it up') && look.textContent.endsWith(find('look').ask));
    assert.equal(node.querySelector('.record-text').textContent, find('record').text);
    // Every card names itself by its own title, and every icon is one the page has.
    for (const card of node.find('brief-card')) assert.equal(card.attributes['aria-labelledby'], card.querySelector('h2').id);
    for (const use of node.find('use')) assert.ok(HTML.includes('<symbol id="' + use.attributes.href.slice(1) + '"'), use.attributes.href);
  }
});

test('every figure stands on the page with its name, its change and its day', async () => {
  for (const edition of ['US', 'CN']) {
    const payload = await briefOf(edition), node = pageOf(payload), rows = payload.sections.flatMap(({rows: list = []}) => list), shown = node.find('ledger-row');
    assert.equal(shown.length, rows.length);
    rows.forEach(({label, value, change, note = '', text = ''}, i) => {
      const cell = kind => shown[i].querySelector('.' + kind);
      assert.deepEqual([cell('label').textContent, cell('value').textContent, cell('row-text')?.textContent ?? ''], [label + note, value, text]);
      if (change) assert.deepEqual([cell('change').textContent, cell('change').className], [change, 'change ' + {'+': 'up', '-': 'down'}[change[0]]]);
      // A figure without a change leaves no empty column beside its unit.
      else assert.deepEqual([cell('change'), shown[i].className], [null, 'ledger-row two-col'], label);
    });
    for (const {day, value, text, ask} of payload.sections.filter(({id}) => id !== 'record')) {
      for (const words of [value && value + day, text, ask]) if (words) assert.ok(node.textContent.includes(words), words);
    }
  }
});

test('links lead to the published addresses and open apart from the page; any other address is plain text', async () => {
  for (const edition of ['US', 'CN']) {
    const payload = await briefOf(edition), links = pageOf(payload).find('a');
    const wanted = [...payload.sections.flatMap(({links: list = []}) => list).flatMap(({items}) => items), ...payload.credits.flatMap(credit => [...credit.supplied.filter(({url}) => url), credit, ...(credit.licence ? [credit.licence] : [])])];
    assert.deepEqual(links.map(({href, textContent}) => [href, textContent]), wanted.map(({name, url}) => [url, name]));
    for (const link of links) assert.deepEqual([link.target, link.rel], ['_blank', 'noopener noreferrer']);
    payload.credits[0].url = 'javascript:alert(1)';
    assert.equal(pageOf(payload).find('a').length, links.length - 1);
    assert.ok(pageOf(payload).textContent.includes(payload.credits[0].name));
  }
});

test('the credits say what each publisher supplied, and stand as it asks: the day we read it, its licence, its own sentence', async () => {
  const footer = pageOf(await briefOf('US')).querySelector('.footer');
  assert.equal(footer.parts[0].textContent, 'Sources · Fed target range, dollar index (newest release): Federal Reserve · Treasury yields: US Treasury · Financial stress: Office of Financial Research, accessed Dec 24, 2026 · '
    + 'GDP, releases: US Bureau of Economic Analysis · Gold (Pink Sheet, Nov 2026), oil (Pink Sheet, Nov 2026): World Bank, CC BY 4.0 · Consumer prices (newest release), unemployment (newest release): US Bureau of Labor Statistics, accessed Dec 24, 2026');
  assert.equal(footer.parts[1].textContent, 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.');
  assert.equal(pageOf(await briefOf('CN')).querySelector('.footer').parts.length, 1);
});

test('the template keeps the parts of both formats apart, and app.js shows each file with its own', () => {
  for (const [part, schema] of [['brief-grid', 3], ['reading-card', 2], ['context-strip', 2], ['read-card', 2], ['watchlist-section', 2], ['extra-evidence-section', 2]]) {
    assert.match(HTML, new RegExp('<(?:div|section) class="[^"]*' + part + '"[^>]* data-schema="' + schema + '"'), part);
  }
  assert.deepEqual([...new Set(HTML.match(/data-schema="[^"]*"/g))].sort(), ['data-schema="2"', 'data-schema="3"']);
  assert.match(APP, /if \(data\.schemaVersion === 3\) \{ renderBrief\(data, calendar\); return; \}/);
  assert.match(APP, /function renderBrief\(data, calendar\) \{\n {4}var node = pageFor\('3'\);/);
});
