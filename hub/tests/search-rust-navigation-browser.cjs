'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const [id,other,hidden]=Array.from({length:3},()=>require('node:crypto').randomUUID());
require('./phase-fixture.cjs')(dir=>{
  const home=path.join(dir,'.codex','sessions');
  fs.mkdirSync(home,{recursive:true});
  for(const session of [id,other,hidden]){
    const rows=[{type:'session_meta',payload:{id:session,source:'cli',cwd:dir}}];
    for(let i=0;i<15;i++){
      const role=i%2?'user':'assistant',text='배송 '+i+' 확인 '+(session===id?'A':'B');
      rows.push({type:'response_item',timestamp:new Date().toISOString(),payload:{
        type:'message',role,phase:i%2?undefined:'final_answer',content:[{type:i%2?'input_text':'output_text',text}]}});
    }
    fs.writeFileSync(path.join(home,'rollout-'+session+'.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  }
  fs.writeFileSync(path.join(dir,'data/projects.json'),JSON.stringify({projects:[],hidden:[hidden]}));
},async({server,open,errors})=>{
  async function search(session,after,role){
    const r=await server.api('search?'+new URLSearchParams({q:'배송',screens:0,session,after,role}));
    assert.equal(r.status,200);
    return (await r.json()).sessions.map(s=>[s.sessionId,s.hits.map(h=>h.i)]);
  }
  assert.deepEqual(await search(id,5,'user'),[[id,[7,9,11,13]]]);
  assert.deepEqual(await search(id,5,'assistant'),[[id,[6,8,10,12,14]]]);
  assert.deepEqual(await search(hidden,-1,'all'),[]);
  console.log('PASS after role hidden');
  for(const width of [320,390,1280]){
    const p=await open(width);
    await p.evaluate(()=>{state.search.screens=false;runSearch('배송')});
    const group=p.locator('.rgroup').filter({has:p.locator('[data-sid="'+id+'"]')});
    await group.locator('summary').press('Enter');
    assert.equal(await p.locator('.rgroup').count(),2);
    await group.locator('[data-page-hits]').press('Enter');
    const hit=group.locator('.hit[data-at="6"]:focus');
    await hit.waitFor();
    await p.keyboard.press('Tab');
    await p.keyboard.press('Shift+Tab');
    assert.ok(await hit.evaluate(el=>el.matches(':focus-visible')));
    await p.keyboard.press('Enter');
    const target=p.locator('.msg-jump-flash[data-gi="6"]');
    assert.match(await target.innerText(),/배송 6 확인 A/);
    const box=await target.boundingBox();
    assert.ok(box && box.y>=0 && box.y+box.height<=850);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.press('#btnBackRecent','Enter');
    await hit.waitFor();
    assert.equal(await group.locator('details[open] .hit').count(),10);
    await p.click('#searchContext');
    await p.press('#sq','ArrowLeft');
    await p.press('#sq','Escape');
    await p.click('#resetSearch');
    assert.deepEqual(errors,[]);
    console.log('PASS',width);
    await p.close();
  }
}).catch(e=>{console.error(e.message);process.exitCode=1});
