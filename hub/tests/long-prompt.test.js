'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {SearchIndex}=require('../searchindex');
const {fingerprint,projectDeliveryResult}=require('../project-history');
test('long prompt identity survives clipping and distinguishes equal prefixes',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-long-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const index=new SearchIndex(dir,dir,[]),sid='rollout-long-test',file=path.join(dir,sid+'.jsonl');
  const ts=new Date().toISOString(),prefix='가'.repeat(24000);
  const text=prefix+'A',other=prefix+'B';
  const row=(role,text)=>JSON.stringify({timestamp:ts,type:'response_item',payload:{
    type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}});
  fs.writeFileSync(file,row('user',text)+'\n'+row('assistant','ok')+'\n');
  await index.updateFile(file);
  const msg=index.get(sid).msgs[0];
  assert.equal(msg.text,prefix);
  const js=fs.readFileSync(path.join(__dirname,'../public/chat-ui.js'),'utf8');
  const match=vm.runInNewContext(js.slice(js.indexOf('function chatPromptKey'),js.indexOf('function recordPendingChatMessage'))+'\nmatchesChatRecord');
  assert.equal(match({minIndex:0,sentAt:0,text:prefix},msg,0),false);
  const remember=vm.runInNewContext(js.slice(js.indexOf('function rememberLongPrompt'),js.indexOf('function recordPendingChatMessage'))+'\nrememberLongPrompt',{crypto:require('node:crypto').webcrypto,TextEncoder});
  const pending={text,minIndex:0,sentAt:0};
  await new Promise(resolve=>remember(pending,{isConnected:true,_triggerPoll:resolve}));
  assert.equal(match(pending,msg,0),true);
  for (const body of [text,other]) {
    const digest=fingerprint(body);
    const result=projectDeliveryResult({termSessionId:()=>sid,index},{meta:{projectDelivery:{at:Date.parse(ts)-1,digest}}});
    assert.equal(!!result,body===text);
    assert.equal(match({minIndex:0,sentAt:0,text:body,promptDigest:digest},msg,0),body===text);
  }
});
