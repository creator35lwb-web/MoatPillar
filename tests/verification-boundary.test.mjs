import test from 'node:test';
import assert from 'node:assert/strict';
import policy from '../src/n8n/analysis-policy.js';
import {verificationPresentation} from '../docs/dashboard-state.mjs';
import {withheldPayload} from './dashboard-contract-fixtures.mjs';
import {runNode,verify,groundTruth,validAnalysis,everyFact,suffixFor,FIXTURE_NOW} from './helpers/n8n.mjs';

// The step that checks the AI's answer, and the only one that adds a call to the ledger. It is switched off while the
// AI's daily call rests (W80); nothing of an answer reaches a brief meanwhile (tests/whole-brief.test.mjs).
const timeKey = edition => (edition === 'CN' ? 'csi300MarketTime' : 'sp500MarketTime');

const rejected = [
  ['unstructured prose',()=> 'The market outlook remains constructive and every reader should remain optimistic.'],
  ['malformed JSON',()=> '{"claims":['],
  ['code fence',ed => '```json\n' + JSON.stringify(validAnalysis(ed)) + '\n```'],
  ['null JSON',()=> 'null'],
  ['array JSON',()=> '[]'],
  ['null claim',ed => ({...validAnalysis(ed),claims:[null]})],
  ['seventh unchecked claim',ed => {const a=validAnalysis(ed);a.claims=Array.from({length:6},()=>structuredClone(a.claims[0]));a.claims.push({claim:'Gold is worth 987654 dollars.',basedOn:['gold'],direction:'neutral'});return a;}],
  ['sixth claim has unavailable evidence',ed => {const a=validAnalysis(ed);a.claims=Array.from({length:6},()=>structuredClone(a.claims[0]));a.claims[5].basedOn=['missingMetric'];return a;}],
  ['numeric sentiment',ed => ({...validAnalysis(ed),sentiment:'Bearish, guaranteed return 987654%'})],
  ['numeric confidence',ed => ({...validAnalysis(ed),confidence:'987654%'})],
  ['spelled number',ed => {const a=validAnalysis(ed);a.claims[0].claim='Gold is worth nine billion dollars.';return a;}],
  ['unicode digits',ed => {const a=validAnalysis(ed);a.claims[0].claim='Gold is worth ９８７６５４ dollars.';return a;}],
  ['numeric interpretation',ed => ({...validAnalysis(ed),interpretation:'Expect a return of 987654%.'})],
  ['numeric wisdom',ed => ({...validAnalysis(ed),wisdom:'Hold for three years.'})],
  ['missing claim text',ed => {const a=validAnalysis(ed);delete a.claims[0].claim;return a;}],
  ['empty claims',ed => ({...validAnalysis(ed),claims:[]})],
  ['missing wisdom',ed => {const a=validAnalysis(ed);delete a.wisdom;return a;}],
  ['unknown top-level field',ed => ({...validAnalysis(ed),secret:'ignored extra prose'})],
  ['empty attribution',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=[];return a;}],
  ['string attribution',ed => {const a=validAnalysis(ed);a.claims[0].basedOn='gold';return a;}],
  ['duplicate attribution',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=['gold','gold'];return a;}],
  ['null citation',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=[null];return a;}],
  ['unknown citation',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=['inventedMetric'];return a;}],
  ['inherited citation',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=['constructor'];return a;}],
  ['missing headline',ed => {const a=validAnalysis(ed);a.claims[0].basedOn=['headline_999999'];return a;}],
  ['invalid direction',ed => {const a=validAnalysis(ed);a.claims[0].direction='optimistic';return a;}],
  ['direction-label conflict',ed => ({...validAnalysis(ed),sentiment:'Bullish'})],
  ['oversize prose',ed => ({...validAnalysis(ed),interpretation:'x'.repeat(1201)})],
];

for (const edition of ['US','CN']) {
  test(`${edition}: an approved answer is handed on whole, with its call in the ledger and without the raw text`,()=>{
    const {data,state}=verify(edition,validAnalysis(edition));
    assert.equal(data._verification.status,'PASS');
    assert.deepEqual(data.approvedAnalysis,{version:1,edition,analysis:validAnalysis(edition)});
    const approval=policy.readApproval(data,edition);
    assert.deepEqual(policy.verificationFor(approval,data),{version:1,status:'approved',checkedClaims:1,reasonCodes:[]});
    assert.equal(state.mpLedger[edition].length,1);
    assert.equal(state.mpLedger[edition][0].verdict,'PASS');
    for(const key of ['text','response','llmAnalysis','_structured']) assert.equal(Object.hasOwn(data,key),false);
  });
  for (const [label,candidate] of rejected) {
    test(`${edition}: ${label} is withheld, and nothing of the answer is handed on`,()=>{
      const {data,state}=verify(edition,candidate(edition)),{_verification:verification}=data;
      assert.deepEqual([verification.status,verification.action,data.approvedAnalysis],['FAIL','withheld',null]);
      assert.ok(verification.reasonCodes.length);
      assert.doesNotMatch(JSON.stringify(data),/987654|nine billion|every reader should remain optimistic|"claims"/);
      const shown=policy.verificationFor(policy.readApproval(data,edition),data);
      assert.deepEqual([shown.status,shown.checkedClaims,shown.reasonCodes],['withheld',0,verification.reasonCodes]);
      assert.ok(!state.mpLedger?.[edition]?.length);
    });
  }
  for(const unavailable of ['N/A','NaN%','1e999',null,Infinity]) {
    test(`${edition}: unavailable source ${unavailable} cannot support a claim`,()=>{
      const data=groundTruth(edition);data.gold=unavailable;
      const a=validAnalysis(edition);a.claims[0].basedOn=['gold'];
      assert.deepEqual(verify(edition,a,{data}).data._verification.reasonCodes,['FACT_UNAVAILABLE']);
      assert.ok(!Object.hasOwn(policy.collectFacts(data,edition),'gold'));
    });
  }
  test(`${edition}: without an answer the figures are handed on, and the reason is that there was none`,()=>{
    const {data}=verify(edition,'');
    assert.deepEqual([data._verification.reasonCodes,data.gold],[['MODEL_OUTPUT_UNAVAILABLE'],'$2000']);
  });
  test(`${edition}: six accepted claims are counted and kept`,()=>{
    const a=validAnalysis(edition);a.claims=Array.from({length:6},()=>structuredClone(a.claims[0]));const {data}=verify(edition,a);
    assert.deepEqual([data._verification.checked,data.approvedAnalysis.analysis.claims.length],[6,6]);
  });
  test(`${edition}: a claim may rest on the watchlist and on a headline, by its own number`,()=>{
    const a=validAnalysis(edition);a.claims[0].basedOn=['acmeChange','headline_1'];
    const {data}=verify(edition,a);
    assert.equal(data._verification.status,'PASS');assert.equal(policy.collectFacts(data,edition).acmeChange,'+0.50%');
    const later=groundTruth(edition);later.headlinesList=['', 'Available later headline.'];
    a.claims[0].basedOn=['headline_2'];assert.equal(verify(edition,a,{data:later}).data._verification.status,'PASS');
    a.claims[0].basedOn=['headline_1'];assert.deepEqual(verify(edition,a,{data:later}).data._verification.reasonCodes,['HEADLINE_UNAVAILABLE']);
  });
  test(`${edition}: every fact in the form its source wrote it may be cited`,()=>{
    const {facts,data,analysis}=everyFact(edition);
    assert.deepEqual(policy.collectFacts(data,edition),facts);
    const {_verification:verification}=verify(edition,analysis,{data}).data;
    assert.deepEqual([verification.status,verification.checked],['PASS',analysis.claims.length]);
  });
  test(`${edition}: an old approval or raw prose in the input is not passed on`,()=>{
    const data={...groundTruth(edition),_structured:validAnalysis(edition),_verification:{status:'PASS'},approvedAnalysis:{version:1,edition,analysis:validAnalysis(edition)},
      text:'Leaked 987654',llmAnalysis:'Leaked 987654'};
    const checked=runNode('verify-ai-analysis'+suffixFor(edition),[{json:data}])[0].json;
    assert.deepEqual([checked._verification.status,checked.approvedAnalysis],['FAIL',null]);
    assert.doesNotMatch(JSON.stringify(checked),/Leaked 987654|Equities face pressure/);
  });
  for(const [label,modify,code] of [
    ['changed prose',data=>{data.approvedAnalysis.analysis.sentiment='Bearish 987654%';},'SENTIMENT_INVALID'],
    ['missing approval',data=>{delete data.approvedAnalysis;},'APPROVAL_MISSING'],
    ['missing verdict',data=>{delete data._verification;},'APPROVAL_MISSING'],
    ['mismatched checked count',data=>{data._verification.checked=0;},'APPROVAL_COUNT_MISMATCH'],
    ['wrong edition',data=>{data.approvedAnalysis.edition=edition==='US'?'CN':'US';},'APPROVAL_MISSING'],
    ['unavailable approved evidence',data=>{delete data[edition==='US'?'sp500Change':'csi300Change'];},'FACT_UNAVAILABLE'],
  ]) {
    test(`${edition}: an approval is read again before use, and ${label} ends it`,()=>{
      const {data}=verify(edition,validAnalysis(edition));modify(data);
      const approval=policy.readApproval(data,edition);
      assert.deepEqual([approval.ok,approval.analysis,approval.reasonCodes.includes(code)],[false,null,true]);
      assert.equal(policy.verificationFor(approval,data).status,'withheld');
    });
  }
  test(`${edition}: verification exceptions cannot return raw model input`,()=>{
    const r=runNode('verify-ai-analysis'+suffixFor(edition),[],{context:{$input:{all(){throw new Error('probe');}}}});
    assert.equal(r[0].json._verification.status,'FAIL');assert.equal(r[0].json.approvedAnalysis,null);
    assert.equal(r[0].json._verification.reasonCodes[0],'VERIFICATION_EXCEPTION');
  });
  test(`${edition}: live session, same-day, and history-cap ledger guards remain`,()=>{
    const data=groundTruth(edition),key=timeKey(edition),mt=data[key];
    const state={mpLedger:{[edition]:[{date:'2026-09-09',sentiment:'Bearish',marketTime:mt,verdict:'PASS'}]}};
    verify(edition,validAnalysis(edition),{data,state});assert.equal(state.mpLedger[edition].length,1);
    data[key]=mt+86400;
    verify(edition,validAnalysis(edition),{data,state});assert.equal(state.mpLedger[edition].length,2);
    verify(edition,validAnalysis(edition),{data,state});assert.equal(state.mpLedger[edition].length,2);
    const many={mpLedger:{[edition]:Array.from({length:30},(_,i)=>({date:'2026-08-'+String(i+1).padStart(2,'0'),sentiment:'Bearish',marketTime:mt-86400,verdict:'PASS'}))}};
    verify(edition,validAnalysis(edition),{data,state:many});assert.equal(many.mpLedger[edition].length,30);assert.equal(many.mpLedger[edition].at(-1).date,FIXTURE_NOW.slice(0,10));
  });
  for(const marketTime of [undefined,null,0,-1,NaN,Infinity,'1789066800']) {
    test(`${edition}: unavailable session ${marketTime} approves commentary without adding a scoreable prior`,()=>{
      const data=groundTruth(edition),key=timeKey(edition),previousTime=data[key];
      if(marketTime===undefined) delete data[key];else data[key]=marketTime;
      const prior={date:'2026-09-09',sentiment:'Bearish',marketTime:previousTime,verdict:'PASS'};
      const state={mpLedger:{[edition]:[prior]}},logs=[];
      const r=verify(edition,validAnalysis(edition),{data,state,context:{console:{log(){},error(message){logs.push(message);}}}});
      assert.equal(r.data._verification.status,'PASS');
      assert.equal(state.mpLedger[edition].length,1);assert.equal(state.mpLedger[edition][0],prior);
      assert.ok(logs.some(line=>line.includes('benchmark session time unavailable')));
    });
  }
  test(`${edition}: an older unknown-session record cannot mask the timestamped prior`,()=>{
    const data=groundTruth(edition),key=timeKey(edition);
    const state={mpLedger:{[edition]:[
      {date:'2026-09-08',sentiment:'Bearish',marketTime:data[key],verdict:'PASS'},
      {date:'2026-09-09',sentiment:'Bearish',marketTime:null,verdict:'PASS'},
    ]}};
    verify(edition,validAnalysis(edition),{data,state});assert.equal(state.mpLedger[edition].length,2);
    data[key]+=86400;verify(edition,validAnalysis(edition),{data,state});assert.equal(state.mpLedger[edition].length,3);
  });
  test(`${edition}: in an outage nothing is approved, and the ledger stays as it is`,()=>{
    const data=groundTruth(edition);data._health.status='OUTAGE';const r=verify(edition,validAnalysis(edition),{data});
    assert.deepEqual([r.data.approvedAnalysis,r.data._verification.reasonCodes],[null,['SOURCE_HEALTH_UNAVAILABLE']]);assert.ok(!r.state.mpLedger?.[edition]?.length);
  });
  test(`${edition}: ledger storage failure does not break an approval`,()=>{
    const r=verify(edition,validAnalysis(edition),{context:{$getWorkflowStaticData(){throw new Error('storage unavailable');}}});
    assert.equal(r.data._verification.status,'PASS');
  });
  test(`${edition}: fallback provenance comes from executed node, not model self-report`,()=>{
    const a=validAnalysis(edition),text=JSON.stringify(a),{data}=verify(edition,a,{context:{$:()=>({all:()=>[{json:{text}}]})}});
    assert.deepEqual([data._analysisProvider,data._analysisModel],['Groq','openai/gpt-oss-120b']);
  });
}

test('numeric policy states a bounded lexicon and catches nonfinite values',()=>{
  for(const value of ['nine billion dollars','９８７','١٢٣','Ⅸ','three years']) assert.equal(policy.hasNumericText(value),true);
  assert.equal(policy.hasNumericText('Keep a margin of safety.'),false);
  assert.equal(policy.isUsableFact('1e999','gold'),false);
  assert.equal(policy.isUsableFact('NaN%','gold'),false);
  assert.equal(policy.isUsableFact(0,'fearGreedValue'),true);
  for(const value of ['junk1','1.2.3','1,23','123,4567','1e999','2% (unspecified)','']) assert.equal(policy.isUsableFact(value,'gold'),false);
  for(const value of ['+1.5% (QoQ)','+1.5% (QoQ annualized)','+4.96%','+3.2% (YoY)']) assert.equal(policy.isUsableFact(value,'gdpValue'),true);
  for(const value of ['$65,123','4,702.03','$4,414.20','6.7442','-2.00%']) assert.equal(policy.isUsableFact(value,'gold'),true);
  assert.equal(policy.isUsableFact(7,'maSignal'),false);assert.equal(policy.isUsableFact('Golden Cross','maSignal'),true);
  for(const value of [-1,101,'200','64%','$64']) assert.equal(policy.isUsableFact(value,'fearGreedValue'),false);
});

test('only ordinary HTTP(S) source links are emitted',()=>{
  for(const value of ['javascript:alert(1)','https://user:pass@example.com/news','https://example.com\\evil','data:text/html,hello']) assert.equal(policy.safeHttpUrl(value),null);
  assert.equal(policy.safeHttpUrl('https://example.com/news?a=b'),'https://example.com/news?a=b');
});

// W5: "unavailable" (no analysis existed to check) is not "withheld" (one existed and failed a check). The dashboard
// gives the reason for the codes of a brief that had commentary.
test('the dashboard says why a brief has no analysis', () => {
  const advising=validAnalysis('US');advising.claims[0].claim='Investors should trim positions as prices fall.';
  const uncited=validAnalysis('US');uncited.claims[0].basedOn=['inventedMetric'];
  // A claim that cites only long-term valuation must be neutral (W15).
  const anchored=validAnalysis('US');anchored.claims[0].basedOn=['buffettIndicator','shillerPE'];
  const valued={...groundTruth('US'),buffettIndicator:'251%',shillerPE:'41.9'};
  const outage={...groundTruth('US'),_health:{status:'OUTAGE',missing:['ALL'],suspect:[]}};
  for (const [label,candidate,words,data] of [
    ['no model responded','',/commentary unavailable: the model did not return a response/],
    ['malformed JSON','{"claims":[',/commentary withheld: the response failed the required format or consistency checks/],
    ['unknown citation',uncited,/withheld: its evidence references failed attribution checks/],
    ['numeric text',{...validAnalysis('US'),interpretation:'Expect a return of 987654%.'},/withheld: its text triggered the numerical-language filter/],
    ['advice in a claim',advising,/withheld: it told readers what to do with their money/],
    ['valuation as direction',anchored,/withheld: it used long-term valuation as short-term evidence/,valued],
    ['outage',validAnalysis('US'),/commentary unavailable: sufficient source data and health checks were not available/,outage],
  ]) {
    const checked=verify('US',candidate,{data}).data,verification=policy.verificationFor(policy.readApproval(checked,'US'),checked);
    assert.match(verificationPresentation({...withheldPayload(),verification}).message,words,label);
  }
});
