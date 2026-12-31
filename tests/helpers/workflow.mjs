import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {runCodeStep} from './fetch-node.mjs';

// The whole workflow from one trigger, along its own connections, as n8n 2.22.6 runs it (read in its source on
// 2026-12-30). A step that is switched off hands on its first input. A step without items stops its branch. The merge
// step waits for both inputs, and gives nothing if one never comes.
const TEMPLATE = JSON.parse(readFileSync(new URL('../../scripts/workflow-template.json', import.meta.url), 'utf8'));

function valueOf(parameter, $json) {
  if (typeof parameter !== 'string' || !parameter.startsWith('=')) return parameter;
  const read = expression => vm.runInNewContext('(' + expression + ')', {$json}), [, only] = /^=\{\{((?:(?!\}\}).)*)\}\}$/s.exec(parameter) ?? [];
  return only ? read(only) : parameter.slice(1).replaceAll(/\{\{(.*?)\}\}/gs, (_, expression) => read(expression));
}
const isObject = value => typeof value === 'object' && value !== null;
function merged(one, other) {
  if (!isObject(one) || !isObject(other)) return other === undefined ? one : other;
  const all = Array.isArray(other) ? [...one] : {...one};
  for (const [key, value] of Object.entries(other)) all[key] = merged(one[key], value);
  return all;
}

// `change(nodes)` may alter the copy of the steps, by name, before the run. What a run does outside itself is kept:
// asked (addresses), sent (posts with their buttons) and published (files).
export async function runWorkflow(trigger, {respond, now, state = {}, form = {}, change = () => {}, edit}) {
  const nodes = structuredClone(Object.fromEntries(TEMPLATE.nodes.map(node => [node.name, node]))), {connections} = TEMPLATE;
  change(nodes);
  const run = {state, asked: [], logs: [], sent: [], published: [], ran: [], outputs: {}};

  const STEPS = {
    scheduleTrigger: () => [[{json: {}}]],
    formTrigger: () => [[{json: form}]],
    set: ({parameters}, [items]) => [items.map(({json}) => ({json: Object.fromEntries(parameters.assignments.assignments.map(({name, value}) => [name, valueOf(value, json)]))}))],
    if: (node, [items]) => [items.filter(({json}) => json.text), items.filter(({json}) => !json.text)],
    merge: (node, [one, other]) => [one && other ? one.flatMap(a => other.map(b => ({json: merged(a.json, b.json)}))) : []],
    code: async ({name}, [items]) => {
      const {items: output, requested, logs} = await runCodeStep(name, {items, respond, now, state, edit});
      run.asked.push(...requested.map(({url}) => url));
      run.logs.push(...logs);
      return [output];
    },
    telegram: ({name, parameters}, [items]) => {
      for (const {json} of items) {
        const buttons = (parameters.inlineKeyboard?.rows ?? []).flatMap(({row}) => row.buttons).map(({text, additionalFields}) => [text, valueOf(additionalFields.url, json)]);
        run.sent.push({step: name, text: valueOf(parameters.text, json), buttons});
      }
      return [items.map(() => ({json: {ok: true}}))];
    },
    github: ({parameters}, [items]) => {
      for (const {json} of items) run.published.push({path: parameters.filePath, content: valueOf(parameters.fileContent, json), message: valueOf(parameters.commitMessage, json)});
      return [items.map(() => ({json: {ok: true}}))];
    },
  };
  async function step(node, inputs) {
    if (node.disabled) return [inputs[0] ?? []];
    const kind = node.type.split('.').at(-1);
    if (!STEPS[kind]) throw new Error('the step "' + node.name + '" must not run in this test');
    run.ran.push(node.name);
    try { return await STEPS[kind](node, inputs); } catch (e) {
      if (node.continueOnFail || node.onError === 'continueRegularOutput') return [[{json: {error: e.message}}]];
      throw e;
    }
  }

  const inputsOf = name => new Set(Object.values(connections).flatMap(({main}) => (main ?? []).flat()).filter(target => target?.node === name).map(({index}) => index)).size;
  const queue = [[trigger, [[{json: {}}]]]], waiting = new Map();
  function deliver({node, index}, items) {
    const inputs = waiting.get(node) ?? [];
    inputs[index] = items;
    if (Object.keys(inputs).length < inputsOf(node)) waiting.set(node, inputs);
    else { waiting.delete(node); queue.push([node, inputs]); }
  }
  while (queue.length || waiting.size) {
    if (!queue.length) {
      const [first] = waiting;
      waiting.delete(first[0]);
      queue.push(first);
    }
    const [name, inputs] = queue.shift(), outputs = await step(nodes[name], inputs);
    run.outputs[name] = outputs;
    (connections[name]?.main ?? []).forEach((targets, output) => {
      if (outputs[output]?.length) for (const target of targets ?? []) deliver(target, outputs[output]);
    });
  }
  return run;
}
