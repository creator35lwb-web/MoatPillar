import vm from 'node:vm';
import {buildNodeSource} from '../../scripts/node-source.mjs';

// The clock of a run: `new Date()` and Date.now() stand still, and every other use is JavaScript's own.
export const clockAt = now => class extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};

// n8n's request function hands over any answer that is JSON already parsed, also with `json: false` and whatever its
// content type (read in n8n 2.22.6, 2026-12-30). Only a request for the encoding 'text' gets the text.
function asN8nAnswers(answer, {encoding}) {
  if (typeof answer !== 'string' || encoding === 'text') return answer;
  try { return JSON.parse(answer); } catch { return answer; }
}

// Runs the actual body of a Code step with local answers and immediate timers. There is no network function in the
// sandbox: `respond(options, attempt)` answers every request. `edit(body, name)` may change a step's body, to see what the
// rest does when one part of it breaks.
export async function runCodeStep(name, {respond, now, items = [{json: {}}], state = {}, edit = code => code}) {
  const requested = [], delays = [], logs = [], log = (...args) => { logs.push(args.join(' ')); };
  const output = await vm.runInNewContext('(async function(){\n' + edit(buildNodeSource(name), name) + '\n}).call({helpers})', {
    helpers: {async httpRequest(options) {
      requested.push(structuredClone(options));
      return asN8nAnswers(await respond(options, requested.length), options);
    }},
    $input: {all: () => items, first: () => items[0]}, $getWorkflowStaticData: () => state, Date: clockAt(now), Buffer,
    setTimeout(callback, milliseconds) { delays.push(milliseconds); callback(); }, console: {log, error: log, warn: log},
  }, {timeout: 2000});
  return {items: structuredClone(output), requested, delays, logs};
}
// A market fetch: `data` is what it hands on.
export async function runFetch(edition, respond, now, edit) {
  const run = await runCodeStep(edition === 'CN' ? 'Fetch All China Market Data' : 'Fetch All Market Data', {respond, now, edit});
  return {...run, data: run.items[0].json, asked: run.requested.map(({url}) => url)};
}
