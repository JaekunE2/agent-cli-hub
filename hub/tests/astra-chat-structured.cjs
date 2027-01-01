'use strict';
const a=require('node:assert/strict');
module.exports=async(p,press)=>{
  const loc=s=>p.locator(s+':visible'),calls=[];
  const servers=[{id:'demo',label:'장비',models:['A','B']}];
  await p.route('**/api/local-llm/servers*',r=>r.fulfill({json:{servers,efforts:['auto','high']}}));
  const buttons=[{label:'거부',value:'deny'},{label:'이번만 승인',value:'allow-once'}];
  const messages=[{role:'user',text:'검증해 주세요.'},{role:'assistant',text:'파일 확인 결과입니다.'}];
  let chat;
  await p.route('**/api/structured-chat?*',r=>{
    const req=r.request();
    if(req.method()==='POST'){
      const b=req.postDataJSON();
      calls.push([b.action,b.value||b.queueId||'',b.promptId||'']);
      chat={...chat,revision:chat.revision+1,status:b.value==='allow-once'?'working':'done',prompt:null};
      if(b.action==='queue-remove')chat.queue=chat.queue.filter(x=>x.id!==b.queueId);
      if(b.action==='queue-resume')chat.queue=[];
    }
    return r.fulfill({json:chat});
  });
  for(const {label,value:id} of buttons){
    const prompt={id,title:'확인 요청 '.repeat(40),buttons,localOnly:true,expiresAt:Date.now()+60000};
    chat={id,agent:'codex',cwd:'D:/demo',revision:1,messages,status:'waiting',partial:'',prompt};
    await p.evaluate(id=>select({kind:'structured',id}),id);
    const box=loc('[data-structured-prompt]');
    await box.waitFor();
    a.ok(await box.evaluate(e=>e.scrollHeight===e.clientHeight&&e.scrollWidth===e.clientWidth&&
      e.firstChild.getBoundingClientRect().top>=e.getBoundingClientRect().top));
    if(p.viewportSize().width===390)a.ok(await box.locator('button').evaluateAll(bs=>bs.every(b=>b.offsetHeight>=40)));
    await box.locator('span').press('End');
    await p.keyboard.press('Tab');
    a.equal(await p.evaluate(()=>document.activeElement.textContent),'거부');
    await press(box.getByRole('button',{name:label}));
    await box.waitFor({state:'hidden'});
    a.deepEqual(calls.at(-1),['answer',id,id]);
    if(id==='allow-once'){
      const text=loc('.chat-comp-host textarea');
      await text.fill('보존 초안');
      await press(loc('[data-structured-stop]'));
      await loc('.chat-send-btn').waitFor();
      a.equal(await text.inputValue(),'보존 초안');
    }
    await press(loc('[data-msg-action=quote]').last());
    await press(loc('[data-structured-quote-clear]'));
    a.ok(await p.locator('[data-structured-quote]').isHidden());
  }
  a.deepEqual(calls.slice(2),[['stop','','']]);
  chat={...chat,id:'queue',agent:'local',account:'A',serverId:'demo',toolSeq:1,queue:[{id:'a',text:'검증'},{id:'b',text:'보고'}]};
  await p.evaluate(()=>select({kind:'structured',id:'queue'}));
  await press(loc('[data-queue-fold]'));
  await press(loc('[data-queue-action=queue-remove][data-id=b]'));
  await loc('[data-queue-fold]').waitFor({state:'hidden'});
  await press(loc('[data-queue-action=queue-resume]'));
  await loc('[data-structured-queue]').waitFor({state:'hidden'});
  a.deepEqual(calls.slice(3),[['queue-remove','b',''],['queue-resume','','']]);
};
