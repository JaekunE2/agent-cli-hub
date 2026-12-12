'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const title=require('../plugins/mobile-web/push-title');
const {fixture,subscription}=require('./web-push-fixture');
const sid='12345678-aaaa-0000-0000-123456789abc';
const display=(_,doc)=>doc?.title;

test('encrypted push picks the current session name, even without a Hub window',async t=>{
  const terminal={id:'7',startedAt:1,agent:'codex',status:'busy',lastInputAt:80,
    liveTitle:'✳ Codex',customTitle:'예전 이름',exited:null};
  const names=new Map([[sid,'주문 화면 개선']]);
  const hub={
    terms:new Map([['7',terminal]]),termInfo:term=>({...term}),termSessionId:()=>sid,
    conversationBranches:{hasTitleSetting:id=>names.has(id),getTitle:id=>names.get(id)},
    index:new Map([[sid,{title:'원래 이름',firstPrompt:'private'}]]),sessionDisplayTitle:display,
  };
  const events=[],device=subscription();
  const box=fixture(async(_,req)=>{
    events.push(device.decrypt(req.body));
    return new Response('',{status:201});
  },hub);
  t.after(box.close);
  await box.call('subscribe',device.sub,(await box.call()).publicKey);
  box.push.observe();
  terminal.status='idle';
  box.push.observe();
  box.push.observe();
  names.set(sid,'새 이름');
  box.push.notify('term:7','waiting','codex');
  names.set(sid,'');
  box.push.notify('recent:'+sid,'done','codex');
  box.push.notify('term:7','stopped','codex');
  assert.deepEqual(events,[
    {target:'term:7',agent:'codex',status:'done',title:'주문 화면 개선'},
    {target:'term:7',agent:'codex',status:'waiting',title:'새 이름'},
    {target:'recent:'+sid,agent:'codex',status:'done',title:'원래 이름'},
    {target:'term:7',agent:'codex',status:'stopped',title:'원래 이름'},
  ]);
});

test('API sessions use only display titles and honor a Hub override',()=>{
  const hub={sessionDisplayTitle:display};
  for(const target of ['structured:chat-'+sid,'gemini:gemini-'+sid]){
    assert.equal(title(hub,target,{title:'대화 이름',text:'private'}),'대화 이름');
    assert.equal(title(hub,target,{firstPrompt:'private'}),'');
    const named={...hub,conversationBranches:{hasTitleSetting:()=>true,getTitle:()=>'직접 지정'}};
    assert.equal(title(named,target,{title:'기본'}),'직접 지정');
  }
});
