import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// FRED's API terms ask every application to show this notice prominently, word for word
// (fred.stlouisfed.org/legal, read 2026-12-29).
const FRED_NOTICE = 'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.';
const read = path => readFileSync(path, 'utf8');
const code = ['src/n8n', 'scripts'].flatMap(folder => readdirSync(folder).filter(name => /\.m?js$/.test(name)).map(name => read(folder + '/' + name)));

test('while the code calls the FRED API, the dashboard and the README show FRED\'s notice', () => {
  assert.ok(code.some(text => text.includes('api.stlouisfed.org')), 'the notice can go once nothing calls FRED');
  const footer = /<footer class="footer">[\s\S]*?<\/footer>/.exec(read('docs/index.html'))[0];
  assert.ok(footer.includes('<p>' + FRED_NOTICE + '</p>'), 'the dashboard footer, on every edition');
  for (const page of ['README.md', 'CREDITS.md']) assert.ok(read(page).includes(FRED_NOTICE), page);
});
