'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  const app = await fixture({list:()=>[],hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    p.setDefaultTimeout(6500);
    const errors=[], switches=[], privateId='a1'.repeat(30), mailbox='fixture@example.invalid';
    p.on('pageerror',e=>errors.push(e.name));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.type());});
    const candidates=[
      {agent:'codex',id:'project-key',displayName:'설계',label:'project-key',plan:'Pro'},
      {agent:'codex',id:privateId,label:'문서 작업',plan:'Plus',current:true},
      {agent:'claude',id:'project-key',label:'검토'},
      {agent:'agy',id:'alias-2',label:'민트',googleLogin:true,standby:true,selectable:false},
      {agent:'agy',id:'alias-3',label:mailbox,googleLogin:true,active:true,selectable:false},
      {agent:'agy',id:'alias-4',label:'개발',plan:'Ultra'},
    ];
    const term={id:'2',agent:'codex',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',accountId:privateId,
      exited:null,startedAt:101,status:'idle',model:'first',effort:'high'};
    const models=['first','second'].map(id=>({id,label:id,efforts:['low','high']}));
    await p.route('**/*',r=>{
      const req=r.request(), url=new URL(req.url());
      if(url.origin!==app.url) return r.abort();
      const send=json=>r.fulfill({json});
      switch(url.pathname) {
        case '/api/overview':return send({terms:[term],live:[],consoles:[]});
        case '/api/projects/cli-options':return send({options:{codex:{models}}});
        case '/api/switch/candidates':return send({candidates});
        case '/api/switch': {
          const body=req.postDataJSON();
          switches.push(body);
          if(switches.length>1) return send({ok:false,error:'Synthetic refusal'});
          Object.assign(term,{id:'9',startedAt:202,model:body.model,effort:body.effort});
          return send({ok:true,term});
        }
        case '/api/term/new':case '/api/term/send':errors.push(url.pathname);return send({});
        default:return r.continue();
      }
    });
    const acc=p.locator('[data-chat-acc]'), model=p.locator('[data-chat-model-pick]'), effort=p.locator('[data-chat-effort]');
    const open=async(id=privateId)=>{
      await p.tap('[data-chat-tools]');
      await p.getByRole('menuitem',{name:'실행 설정'}).tap();
      await p.waitForFunction(()=>document.querySelector('[data-chat-acc]')?.options.length>=6);
      assert.ok(await acc.inputValue()===id);
    };
    const safe=async sel=>{
      const text=await sel.evaluate(s=>Array.from(s.options,o=>o.label+' '+o.textContent).join(' '));
      assert.ok(![privateId,mailbox,'project-key','alias-2','alias-3','alias-4'].some(id=>text.includes(id)));
      assert.equal(await sel.evaluate(s=>s.querySelectorAll('option:disabled').length),2);
      return text;
    };
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await open();
    assert.match(await safe(acc),/설계.+Pro.+문서 작업.+Plus.+검토.+민트.+개발.+Ultra/);
    assert.match(await p.textContent('[data-chat-saved]'),/first · high.+문서 작업/);
    await acc.tap(); await acc.selectOption('project-key');
    await acc.selectOption(privateId);
    assert.equal(await model.inputValue(),'first');
    assert.equal(await effort.inputValue(),'high');
    await model.tap(); await model.selectOption('second');
    await effort.tap(); await effort.selectOption('low');
    await p.tap('[data-chat-apply]');
    await p.waitForFunction(()=>String(state.sel.id)==='9');
    const [b]=switches;
    assert.ok(b.keepAccount && b.account===privateId && b.expectedStartedAt===101 && b.expectedSessionId===term.sessionId);
    assert.deepEqual([b.model,b.effort,b.requestedAgent],['second','low','codex']);
    await p.goto(app.url+'/?open=t:9&tab=chat');
    await open();
    assert.deepEqual([await model.inputValue(),await effort.inputValue()],['second','low']);
    await acc.selectOption('project-key');
    await p.tap('[data-chat-apply]');
    await p.getByText('Synthetic refusal',{exact:true}).waitFor();
    assert.ok(switches.length===2 && !switches[1].keepAccount && switches[1].account==='project-key');
    await p.tap('[data-chat-settings]');
    await p.locator('[data-chat-prompt]:visible').fill('@agy ');
    await p.waitForFunction(()=>document.querySelector('[data-direct-acc]')?.options.length>=5);
    assert.match(await safe(p.locator('[data-direct-acc]')),/민트.+개발/);
    Object.assign(term,{id:'10',sessionId:null,model:'first'});
    await p.goto(app.url+'/?open=t:10&tab=chat');
    await open();
    await model.selectOption('second');
    await p.tap('[data-chat-apply]');
    await p.getByText(/첫 대화를 시작하고 세션 ID/).waitFor();
    assert.equal(switches.length,2);
    Object.assign(term,{id:'11',agent:'agy',accountId:'alias-3',model:'gemini-test',effort:''});
    await p.goto(app.url+'/?open=t:11&tab=chat');
    await open('alias-3');
    assert.ok(await acc.locator('option:checked').isDisabled());
    assert.ok(!(await p.textContent('[data-chat-saved]')).includes(mailbox));
    assert.equal(await p.inputValue('[data-chat-model]'),'gemini-test');
    assert.equal(await effort.inputValue(),'');
    assert.deepEqual(errors,[]);
    console.log('PASS mobile account names, plans, AGY permissions, switch and reload');
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
