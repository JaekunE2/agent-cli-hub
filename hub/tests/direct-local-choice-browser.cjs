'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fixture=require('./browser-fixture');

(async()=>{
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',title:'fixture',exited:null};
  const servers=['alpha','bravo'].map(id=>({id,label:'서버 '+id,models:['shared']}));
  const app=await fixture({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    const json=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o));return true;};
    if(u.pathname==='/api/overview')return json({terms:[term],consoles:[],live:[],features:{localLlm:true}});
    if(u.pathname==='/api/transcript')return json({agent:'codex',messages:[],total:0});
    if(u.pathname==='/api/local-llm/servers')return json({servers,efforts:u.searchParams.get('server')==='bravo'?['auto','high']:['auto']});
    if(u.pathname==='/api/transcript/sidechat')return json({ok:true,reply:'모의 응답'});
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:650}});
      p.setDefaultTimeout(5000);
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]').first();
      await input.waitFor();
      await p.evaluate(()=>{window.__hubDelegationConfig={accounts:{local:'alpha'},models:{local:'shared'}};});
      const old=Promise.withResolvers();
      await p.route('**/api/local-llm/servers?server=alpha&*',r=>old.resolve(r));
      const seen=p.waitForRequest('**/api/local-llm/servers?server=alpha&*');
      await input.fill('@local 검토');
      await seen;
      const alpha=await old.promise;
      await p.selectOption('[data-direct-acc]','bravo');
      await p.selectOption('[data-direct-effort]','high');
      const done=p.waitForResponse(alpha.request().url());
      await alpha.fulfill({json:{efforts:['auto']}});
      await (await done).finished();
      assert.equal(await p.locator('[data-direct-acc]').evaluate(el=>el.previousElementSibling.textContent),'서버');
      const request=p.waitForRequest(r=>r.url().endsWith('/api/transcript/sidechat'));
      await input.press('Enter');
      const out=(await request).postDataJSON();
      assert.equal(out.account,'bravo');
      assert.equal(out.model,'shared');
      assert.equal(out.question,'검토');
      assert.equal(out.effort,'high');
      await p.locator('[data-direct-cli-bar]').waitFor({state:'hidden'});
      assert.equal(await input.inputValue(),'');
      console.log('PASS direct target',width);
      await p.close();
    }
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
