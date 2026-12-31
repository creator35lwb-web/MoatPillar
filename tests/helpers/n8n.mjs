import vm from 'node:vm';
import {buildNodeSource,readNodeSources} from '../../scripts/node-source.mjs';
import {clockAt} from './fetch-node.mjs';
import {MP_SESSIONS} from './sessions.mjs';
const namesByFile = Object.fromEntries(Object.entries(readNodeSources()).map(([name, descriptor]) => [descriptor.file.replace(/\.js$/, ''), name]));
export const FIXTURE_NOW = '2026-09-10T12:00:00.000Z';
export function runNode(name, items, {state = {}, context = {}} = {}) {
  const source = buildNodeSource(namesByFile[name] || name);
  return vm.runInNewContext('(function(){\n' + source + '\n})()', {
    $input:{all:()=>items,first:()=>items[0]},$getWorkflowStaticData:()=>state,
    $:()=>{throw new Error('Fallback was not executed');},
    console:{log(){},error(){},warn(){}},Date:clockAt(Date.parse(FIXTURE_NOW)),Buffer,...context,
  }, {timeout:2000});
}
export const suffixFor = edition => edition === 'CN' ? '1' : '';
// The benchmark's dated move as the fetch reports it for a run that sees the session of `marketTime`:
// that session and the one before it on the exchange's calendar.
export function datedMove(edition, marketTime) {
  const zone = edition === 'CN' ? 'Asia/Shanghai' : 'America/New_York';
  const session = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(marketTime * 1000));
  return {[edition === 'CN' ? 'csi300' : 'sp500']: {session, close: null, prevSession: MP_SESSIONS.previousSession(edition === 'CN' ? 'CN' : 'US', session),
    prevClose: null, status: 'ok', reason: '', source: 'test fixture'}};
}
// A benchmark market time together with its dated move.
export const marketAt = (edition, marketTime) => ({[(edition === 'CN' ? 'csi300' : 'sp500') + 'MarketTime']: marketTime, indexSessions: datedMove(edition, marketTime)});
// Session times match the fixture clock (2026-09-10 12:00 UTC): the US run sees the Sep 9
// close (16:00 New York); the CN run sees the Sep 10 session after the Shanghai close.
export function groundTruth(edition) {
  return {
    _health:{status:'DEGRADED',missing:['unused sources'],suspect:[]},
    ...(edition === 'CN' ? {csi300:'4702.03',csi300Change:'-2.00%',...marketAt('CN', 1789036800)} : {sp500:'5000',sp500Change:'-2.00%',...marketAt('US', 1788984000)}),
    gold:'$2000',goldChange:'+0.30%',gdpValue:'+1.5% (QoQ annualized)',gdpYear:'2026',
    stockDetails:[{name:'Acme',symbol:'ACME',price:'$100',change:'+0.50%'}],acmeChange:'+0.50%',
    watchlistSummary:'Acme: $100 (+0.50%)',
    headlinesList:['Example source headline about corporate earnings.'],headlinesLinks:['https://example.com/news'],
  };
}
export function validAnalysis(edition) {
  return {sentiment:'Bearish',confidence:'High',claims:[{claim:'Equities face pressure.',basedOn:[edition === 'CN' ? 'csi300Change' : 'sp500Change'],direction:'supports_bearish'}],
    interpretation:'Conditions remain uncertain.',wisdom:'Price is what you pay; value is what you get.'};
}
// The step that checks the AI's commentary, and what it hands on. It is switched off while the AI's daily call rests (W80).
export function verify(edition, candidate, {data = groundTruth(edition),state = {},context = {}} = {}) {
  const items = [{json:data},{json:{text:typeof candidate === 'string' ? candidate : JSON.stringify(candidate)}}];
  return {data:structuredClone(runNode('verify-ai-analysis' + suffixFor(edition),items,{state,context})[0].json),state};
}
// The two steps that write a brief, on what its fetch hands over, one item or a list of them: the post, and the page's
// file, which is null when nothing is published.
export function writeBrief(edition, run, {state = {}, now = FIXTURE_NOW} = {}) {
  const suffix = suffixFor(edition), items = [run].flat().map(json => ({json})), logs = [], log = (...args) => { logs.push(args.join(' ')); };
  const options = {state, context:{Date:clockAt(Date.parse(now)),console:{log,error:log,warn:log}}};
  const [{json:post}] = runNode('compose-telegram-message' + suffix,items,options), [file] = runNode('prepare-dashboard-data' + suffix,items,options);
  return {...post, payload:file ? JSON.parse(file.json.dashboardJson) : null, commitMessage:file?.json.commitMessage, logs, state};
}

// Every fact of an edition as its sources wrote it, with made-up figures, and an analysis that cites each of them.
const FACTS = {
  US: {
    buffettIndicator:'150%',shillerPE:'30.4',yieldCurve:'+0.44%',sp500VsMa200:'+10.0%',maSignal:'Golden Cross',fearGreedValue:64,
    sp500:'5000.64',sp500Change:'+0.62%',dowJones:'40000.93',dowJonesChange:'+0.28%',vix:'14.90',vixChange:'-1.65%',
    gold:'$2399.70',goldChange:'+2.33%',oil:'$70.18',oilChange:'+1.15%',dxy:'99.60',dxyChange:'+0.07%',btc:'$50,123',btcChange:'+0.33%',
    gdpValue:'+1.5% (QoQ)',cpiValue:'3.46%',unemploymentValue:'4.1%',fedRateValue:'3.75%',treasury10Y:'4.69%',treasury2Y:'4.25%',acmeChange:'-0.96%',
  },
  CN: {
    csi300:'4,002.03',csi300Change:'+0.16%',sseComposite:'3,006.59',sseCompositeChange:'+0.67%',szseComponent:'10,316.96',szseComponentChange:'+0.04%',
    hangSeng:'20,937.49',hangSengChange:'+1.05%',gold:'$2,414.20',goldChange:'+0.33%',usdCny:'6.7442',usdCnyChange:'+0.10%',
    gdpValue:'+4.96%',cpiValue:'0.06%',unemploymentValue:'4.62%',acmeChange:'+3.03%',
  },
};
export function everyFact(edition) {
  const facts = structuredClone(FACTS[edition]), keys = Object.keys(facts), claims = [];
  for (let i = 0; i < keys.length; i += 12) claims.push({claim:'Available readings warrant a measured assessment.',basedOn:keys.slice(i,i+12),direction:'neutral'});
  return {facts, data:{...facts,_health:{status:'OK',missing:[],suspect:[]},stockDetails:[{name:'Acme'}]},
    analysis:{...validAnalysis(edition),sentiment:'Neutral',claims}};
}
