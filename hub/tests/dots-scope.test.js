'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = require('../dots-session-scope');
const { RelayEngine } = require('../../apps/ai-relay/background/relay-core');

test('Dot chat and background relay read only the session selected in this turn', async () => {
  const html = fs.readFileSync(require.resolve('../public/dots-app.html'), 'utf8');
  const fn = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
  const reads = [], background = [];
  const ui = {
    initializedDotMsgs: new Set(['a:d']), dispatchedIds: new Set(), dotHubWork: new Map(),
    activityKey: ()=>'key', renderActivity(){}, currentAccount(){}, currentDot(){}, serverMessages:[],
    hubResultPrefix:'[Hub 자동 작업 결과]', beginReply:()=>()=>{}, api:async()=>{},
    runDataBlock:async b=>{reads.push(b.target);return {}}
  };
  vm.runInNewContext(fn('function parseHubDispatchBlocks','async function sendDispatchBlock') +
    fn('function parseHubReadBlocks','async function runDataBlock') +
    fn('async function processAutoDispatches','async function loadMessages'),ui);
  const relay = {
    state:{threads:{}},pushEvent(){},deliver:async()=>true,
    hubCall:async(path,{body})=>{background.push(body.termId);return {ok:true,term:{id:body.termId}}}
  };
  const text = '```hub-read\ntarget: t:340\n```';
  const user = text=>({from:'user',text});
  const dot = id=>({from:'dot',id,text});
  const messages = scope([
    dot('no-context'),user('다시 보내줘\n\n[Hub 현재 열린 세션 목록]\n- t:340'),dot('ordinary'),
    user('[Hub 참조 세션] t:341 · other'),dot('wrong-target'),
    user('[Hub 참조 세션] t:340 · selected'),dot('explicit'),
    user('[AI Relay 123456abcdef] @t:340'),dot('relay'),
    user('전달 실패 (t:340)'),dot('error')
  ]);
  await ui.processAutoDispatches(messages,{id:'a'},{id:'d'});
  for(const m of messages.filter(m=>m.from==='dot'))
    await RelayEngine.prototype.handleDotMessage.call(relay,m,{});
  assert.deepEqual(reads,['t:340']);
  assert.deepEqual(background,['340']);
});
