import vm from 'node:vm';
import {buildNodeSource} from '../../scripts/node-source.mjs';

// The fetch tests' clock: 2026-09-10 19:00 UTC.
export const FETCH_NOW = 1789066800000;

// n8n's request function hands over any answer that is JSON already parsed, also with `json: false` and whatever its
// content type (read in n8n 2.22.6, 2026-12-30). Only a request for the encoding 'text' gets the text.
function asN8nAnswers(answer, {encoding}) {
  if (typeof answer !== 'string' || encoding === 'text') return answer;
  try { return JSON.parse(answer); } catch { return answer; }
}

// Run an actual fetching Code-node body with local responses and immediate timers. There is no
// network function in the sandbox: `respond(options, attempt)` answers every request. `edit` may change the body, to
// see what the rest does when one part of it breaks.
export async function runFetchingNode(name, respond, input = {watchlist: 'ACME'}, now = FETCH_NOW, edit = code => code) {
  const requested = [], delays = [], logs = [];
  class FixedDate extends Date { static now() { return now; } }
  const output = await vm.runInNewContext('(async function(){\n' + edit(buildNodeSource(name)) + '\n}).call({helpers})', {
    helpers: {async httpRequest(options) {
      requested.push(structuredClone(options));
      return asN8nAnswers(await respond(options, requested.length), options);
    }},
    $input: {first: () => ({json: input})}, Date: FixedDate,
    setTimeout(callback, milliseconds) { delays.push(milliseconds); callback(); },
    console: {log(...args) { logs.push(args.join(' ')); }, error(...args) { logs.push(args.join(' ')); }},
  }, {timeout: 2000});
  return {data: structuredClone(output[0].json), requested, delays, logs};
}
