import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const workflow = JSON.parse(readFileSync(new URL('../MarketPulse-Secure/workflows/marketpulse-workflow-CURRENT.json', import.meta.url), 'utf8'));

// 2026-11-23 21:00 MYT: one Gemini request hung for 305 s before "fetch failed". The chain started
// its second try, and the 600 s workflow timeout cancelled the run before the Groq fallback could
// write the brief. A cancelled run also sends no error alert. The timeout must leave room for every
// retry of a hung primary model, and then for the fallback and the publish.
const HANG_MS = 305000;      // the observed hang: Node's default fetch timeout, about 300 s
const AFTER_PRIMARY_MS = 180000; // fetch (about 25-55 s), the Groq fallback and the publish
const tries = node => Math.min(5, Math.max(2, node.maxTries || 3)); // n8n core clamps retries this way

test('the workflow timeout outlasts a hung primary model on every retry, with room for the fallback', () => {
  const timeoutMs = workflow.settings.executionTimeout * 1000;
  const chains = workflow.nodes.filter(n => n.type === '@n8n/n8n-nodes-langchain.chainLlm' && n.retryOnFail);
  assert.ok(chains.length >= 2, 'the US and CN primary chains retry');
  for (const chain of chains) {
    const n = tries(chain);
    const worst = n * HANG_MS + (n - 1) * (chain.waitBetweenTries || 0) + AFTER_PRIMARY_MS;
    assert.ok(worst <= timeoutMs, chain.name + ': worst case ' + worst + ' ms exceeds the ' + timeoutMs + ' ms timeout');
  }
});

// W80: the AI's daily call rests until a yardstick for it may be used. Its steps keep their settings and connections,
// switched off; tests/whole-brief.test.mjs runs the others. n8n starts a model's own node only for a chain that runs.
test('the steps that ask a model, and those that prepare and check its answer, are switched off, and no others', () => {
  const resting = ['Combine All Data', 'Basic LLM Chain', 'Groq Analyst', 'Verify AI Analysis', 'Combine All Data1', 'China Market LLM Chain', 'Groq Analyst1', 'Verify AI Analysis1'];
  assert.deepEqual(new Set(workflow.nodes.filter(({disabled}) => disabled).map(({name}) => name)), new Set(resting));
  const asking = Object.entries(workflow.connections).filter(([, outputs]) => outputs.ai_languageModel).flatMap(([, outputs]) => outputs.ai_languageModel.flat().map(({node}) => node));
  assert.deepEqual(new Set(asking), new Set(['Basic LLM Chain', 'China Market LLM Chain', 'Groq Analyst', 'Groq Analyst1']));
});

// 2026-12-03: Alton switched both Gemini nodes to gemini-3.8-flash. The Verify nodes print the model
// that wrote the brief and record it in the ledger, from a fixed name for the Gemini branch. If that
// name and the model nodes ever differ, every brief and ledger entry names the wrong model.
test('the Verify nodes attribute Gemini briefs to the model the Gemini nodes select', () => {
  const gemini = workflow.nodes.filter(n => n.type === '@n8n/n8n-nodes-langchain.lmChatGoogleGemini');
  assert.equal(gemini.length, 2, 'one Gemini model node per edition');
  const models = new Set(gemini.map(n => n.parameters.modelName.replace(/^models\//, '')));
  assert.equal(models.size, 1, 'both editions use the same Gemini model');
  const [model] = models;
  const verify = workflow.nodes.filter(n => /^Verify AI Analysis1?$/.test(n.name));
  assert.equal(verify.length, 2);
  for (const node of verify) {
    const names = [...node.parameters.jsCode.matchAll(/analysisModel = '(gemini-[^']+)'/g)].map(m => m[1]);
    assert.deepEqual(names, [model], node.name + ' attributes Gemini briefs to ' + names.join(', ') + ', not ' + model);
  }
});
