'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(require('./memory-fixture.cjs'),async({open,post,data})=>{
  async function api(route,body){
    const res=await post(route,body);
    a.equal(res.status,200,body.action);
    return res.json();
  }
  const {binding}=await api('shared-library',{action:'list'});
  await api('shared-library',{action:'auto-learning',binding,agent:'codex',includeRequests:true});
  for(const width of [1280,390]){
    const cwd=width===390?data.other:data.cwd;
    const auto=extra=>api('project-memory',{action:'auto',cwd,...extra});
    await auto({enabled:true});
    const p=await open(width,null,width===390);
    let writes=0;
    p.on('request',r=>{
      if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/project-memory'&&
        r.postDataJSON()?.action==='wiki-learning')writes++;
    });
    const selector='[data-wiki-policy] select',picker=p.locator(selector);
    async function check(value){
      await p.locator(selector+':enabled').waitFor();
      a.equal(await picker.inputValue(),value);
      const {enabled,wiki}=await auto();
      a.equal(enabled,true);
      a.equal(wiki.defaultAgent,'codex');
      a.equal(wiki.defaultIncludeRequests,true);
      a.equal(wiki.inherit,value==='inherit');
      a.equal(wiki.agent,value.endsWith('codex')?'codex':'');
      a.equal(wiki.effectiveAgent,value?'codex':'');
      a.equal(wiki.includeRequest,value==='inherit'||value==='turn-codex');
    }
    async function show(value){
      await p.evaluate(cwd=>{openProjectMemory(cwd)},cwd);
      await check(value);
      a.ok(await p.locator('[data-auto-memory]').isChecked());
      a.equal(await p.locator('.drw-body').evaluate(e=>e.scrollWidth-e.clientWidth),0);
    }
    async function choose(value,cancel=false){
      const before=writes;
      await picker.selectOption(value);
      if(value)await p.locator('.hub-confirm [value='+(cancel?'cancel':'ok')+']').click();
      await check(cancel?'':value);
      a.equal(writes-before,cancel?0:1);
    }
    async function close(){
      await p.keyboard.press('Escape');
      await picker.waitFor({state:'detached'});
    }
    await show('inherit');
    await choose('');
    await close();
    await show('');
    await choose('inherit',true);
    await choose('inherit');
    await choose('codex');
    await choose('turn-codex');
    await close();
    await show('turn-codex');
    await close();
    console.log('PASS shared wiki inheritance, opt-out, cancel and explicit policy',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
