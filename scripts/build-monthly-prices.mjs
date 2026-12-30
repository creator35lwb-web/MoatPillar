// Copies the World Bank's newest monthly average prices of gold and oil to docs/data/monthly-prices.json (W80). The bank
// publishes them under CC BY 4.0 in a spreadsheet, early in a month for the month before. The daily briefs read our copy.
//
//   node scripts/build-monthly-prices.mjs            prints what would be written
//   node scripts/build-monthly-prices.mjs --write    writes docs/data/monthly-prices.json
//
// Any surprise in the page or the spreadsheet (a moved link, another column, an implausible price) ends with an error
// and leaves the published file as it was. A brief then names the price as missing once our copy is too old.
import {readFileSync, writeFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const PAGE = 'https://www.worldbank.org/en/research/commodity-markets';
const FILE = new URL('../docs/data/monthly-prices.json', import.meta.url);
const COLUMNS = {gold: ['Gold', '($/troy oz)', 'US dollars a troy ounce'], oil: ['Crude oil, WTI', '($/bbl)', 'US dollars a barrel']};
const MAX_AGE_MONTHS = 3;

export function fileLink(html) {
  const link = [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href).find(href => /^https:\/\/thedocs\.worldbank\.org\/\S+\/CMO-Historical-Data-Monthly\.xlsx$/.test(href));
  if (!link) throw new Error('the page has no link to the monthly prices');
  return link;
}

// An .xlsx file is a zip of XML files, listed in a directory at its end.
export function unzip(buffer) {
  const files = new Map(), end = buffer.lastIndexOf('PK\u0005\u0006', undefined, 'latin1');
  if (end < 0) throw new Error('the answer is no spreadsheet');
  for (let at = buffer.readUInt32LE(end + 16), left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    const [packed, name, extra, comment] = [buffer.readUInt16LE(at + 10), ...[28, 30, 32].map(field => buffer.readUInt16LE(at + field))];
    const start = buffer.readUInt32LE(at + 42), data = start + 30 + buffer.readUInt16LE(start + 26) + buffer.readUInt16LE(start + 28);
    const body = buffer.subarray(data, data + buffer.readUInt32LE(at + 20));
    files.set(buffer.toString('utf8', at + 46, at + 46 + name), () => (packed ? inflateRawSync(body) : body).toString('utf8'));
    at += 46 + name + extra + comment;
  }
  return name => {
    if (!files.has(name)) throw new Error('the spreadsheet has no ' + name);
    return files.get(name)();
  };
}

// What stands between two marks, or nothing.
function between(text, from, to) {
  const start = text.indexOf(from), end = text.indexOf(to, start + from.length);
  return start < 0 || end < 0 ? '' : text.slice(start + from.length, end);
}
const plain = text => text.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').trim();
// The cells of one sheet, by row number and column letter: {5: {B: 'Crude oil, average'}}.
export function readSheet(read, title) {
  const id = between(between(read('xl/workbook.xml'), 'name="' + title + '"', '>'), 'r:id="', '"');
  const place = read('xl/_rels/workbook.xml.rels').split('<Relationship ').find(entry => id && entry.includes('Id="' + id + '"'));
  if (!place) throw new Error('the spreadsheet has no sheet named ' + title);
  const strings = read('xl/sharedStrings.xml').split('<si>').slice(1).map(entry => plain(entry.split('<t').slice(1).map(part => between(part, '>', '</t>')).join('')));
  const rows = {};
  for (const cell of read('xl/' + between(place, 'Target="', '"')).split('<c ').slice(1)) {
    const [, column, row] = /^r="([A-Z]+)(\d+)"/.exec(cell) ?? [], value = between(cell, '<v>', '</v>');
    if (!column || !value) continue;
    rows[row] ??= {};
    rows[row][column] = cell.split('>')[0].includes(' t="s"') ? strings[Number(value)] : value;
  }
  return rows;
}

const monthIndex = at => Number(at.slice(0, 4)) * 12 + Number(at.slice(5)) - 1;
function newestTwo(rows, [name, unit, unitName], first) {
  const column = Object.keys(rows[first]).find(letter => rows[first][letter] === name);
  if (!column || rows[first + 1]?.[column] !== unit) throw new Error('no column ' + name + ' in ' + unit);
  // Months read "2026M11". One without a price holds a mark instead of a number.
  const prices = Object.values(rows).map(row => ({at: /^(\d{4})M(\d\d)$/.exec(row.A ?? '')?.slice(1).join('-'), value: Number(row[column])}))
    .filter(({at, value}) => at && value > 0).sort((a, b) => b.at.localeCompare(a.at));
  const [{at, value} = {}, {at: beforeAt, value: before} = {}] = prices;
  if (!beforeAt || monthIndex(at) - monthIndex(beforeAt) !== 1) throw new Error(name + ': the two newest months do not follow each other');
  if (before <= value / 2 || before >= value * 2) throw new Error(name + ': the prices of ' + beforeAt + ' and ' + at + ' do not fit together');
  return {at, value, beforeAt, before, unit: unitName};
}
export function newestPrices(workbook, now) {
  const rows = readSheet(unzip(workbook), 'Monthly Prices');
  const first = Number(Object.keys(rows).find(row => Object.values(rows[row]).includes(COLUMNS.gold[0])));
  if (!first) throw new Error('no column Gold');
  const prices = Object.fromEntries(Object.entries(COLUMNS).map(([key, column]) => [key, newestTwo(rows, column, first)]));
  const age = now.getUTCFullYear() * 12 + now.getUTCMonth() - monthIndex(prices.gold.at);
  if (prices.gold.at !== prices.oil.at || age < 1 || age > MAX_AGE_MONTHS) throw new Error('the newest prices are of ' + prices.gold.at + ' and ' + prices.oil.at);
  return prices;
}

// `get` reads an address. What is published now may be replaced by the same month, corrected, or by a later one.
export async function build({get, now = new Date(), published = null}) {
  const fileUrl = fileLink((await get(PAGE)).toString('utf8')), prices = newestPrices(await get(fileUrl), now);
  const earlier = published?.prices?.gold?.at;
  if (earlier && prices.gold.at < earlier) throw new Error('the bank\'s newest month is ' + prices.gold.at + ', and ' + earlier + ' is published already');
  return {schemaVersion: 1, prices, source: 'World Bank, Commodity Price Data (The Pink Sheet), monthly averages', licence: 'CC BY 4.0', sourceUrl: PAGE, fileUrl};
}

async function main() {
  const get = async url => {
    const response = await fetch(url, {headers: {'User-Agent': 'monthly-prices/1.0'}, signal: AbortSignal.timeout(60000)});
    if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + new URL(url).hostname);
    return Buffer.from(await response.arrayBuffer());
  };
  const text = JSON.stringify(await build({get, published: JSON.parse(readFileSync(FILE, 'utf8'))}), null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(FILE, text);
  console.log(text);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
