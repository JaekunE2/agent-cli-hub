'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,check,id})=>{
  await p.evaluate(id=>{
    const record={sessionId:id,agent:'codex',cwd:'D:/demo',firstPrompt:'test'};
    state.recent=[record];
    select({kind:'recent',id,archivedRecord:record},'chat');
  },id);
  await p.fill('[data-chat-prompt]','확인용 초안');
  const btn=p.locator('[data-chat-settings]');
  if(await btn.isVisible())await btn.press('Enter');
  else{
    await act('[data-chat-tools]');
    await p.locator('.more-menu .mm-item').filter({hasText:'실행 설정'}).press('Enter');
  }
  const bar=p.locator('[data-chat-me]');
  await bar.waitFor();
  await check('run','[data-chat-me]',async()=>{
    a.ok(await bar.evaluate(e=>{
      const box=e.querySelector('[data-resume-auto]');
      return box.offsetWidth<=24 && box.closest('label').scrollWidth<=box.parentNode.clientWidth+1 &&
        e.scrollHeight<=e.clientHeight+1;
    }));
  });
  for(const c of ['[data-chat-fast]','[data-resume-auto]']){
    await p.press(c,'Space');
    await p.press(c,'Space');
  }
  for(const f of await bar.locator('select:visible').all()){
    const v=await f.inputValue();
    await f.press('ArrowDown');
    await f.selectOption(v);
  }
  await p.press('[data-resume-auto]','Escape');
  await bar.waitFor({state:'hidden'});
  a.equal(await p.inputValue('[data-chat-prompt]'),'확인용 초안');
  const chat={id:'chat-1',title:'예시',cwd:'D:/demo',agent:'local',account:'A',serverId:'demo',
    effort:'high',toolSeq:0,revision:1,status:'done',partial:'',messages:[{role:'user',text:'예시'}]};
  await p.route('**/api/structured-chat**',r=>r.fulfill({json:chat}));
  await p.route('**/api/local-llm/servers**',r=>r.fulfill({json:{
    servers:[{id:'demo',label:'장비',models:['A','B']}],efforts:['auto','high']}}));
  await p.evaluate(c=>{
    select({kind:'home'});state.sel={kind:'structured',id:c.id};mountStructuredChat(document.querySelector('#view'),viewGen,c);
  },chat);
  const show=()=>act('.chat-conn-bar [aria-label="실행 설정"]');
  await show();
  const field='.run-settings-inline [name=model]';
  await p.selectOption(field,'B');
  await check('run-local','[data-local-run-settings]',async()=>{
    a.ok(await p.locator('[data-local-run-settings]').evaluate(el=>
      Math.abs(el.querySelector('.chat-settings-actions').getBoundingClientRect().bottom-el.getBoundingClientRect().bottom)<=2));
  });
  await act('[data-run-close]');
  await show();
  await p.locator(field+':enabled').waitFor();
  a.equal(await p.inputValue(field),'A');
  await p.press(field,'Escape');
  a.ok(!await p.isVisible(field));
  await show();
  await p.selectOption(field,'B');
  const saved=p.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/structured-chat');
  await act('.run-settings-inline [type=submit]:enabled');
  const cfg=(await saved).postDataJSON();
  a.deepEqual([cfg.action,cfg.account],['configure','B']);
};
