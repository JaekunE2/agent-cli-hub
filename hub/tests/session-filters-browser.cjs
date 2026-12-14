'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const agents=['local','cursor','claude','agy','codex'];
  const sessions=agents.map(agent=>({sessionId:'id-'+agent,agent,title:'test '+agent,mtime:Date.now(),structured:true}));
  const fixture=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    const json=v=>{res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(v));return true;};
    if(u.pathname==='/api/recent'){
      const agent=u.searchParams.get('agent');
      return json({sessions:agent?sessions.filter(s=>s.agent===agent):sessions.slice(1)});
    }
    if(u.pathname==='/api/overview')return json({
      terms:[{id:'7',agent:'cursor',exited:null,status:'busy',title:'Editing',cwd:'D:/demo'}],
      consoles:[],live:[],activeApiChats:[sessions[0]]
    });
  });
  const browser=await chromium.launch(),page=await browser.newPage();
  try{
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(fixture.url+'/#home');
    const picker=page.locator('#side [data-session-agent]');
    const rows=page.locator('.side-history .srow[data-key]');
    const keys=()=>rows.evaluateAll(list=>list.map(el=>el.dataset.key).sort());
    await picker.waitFor();
    const order=el=>el.evaluate(select=>Array.from(select.options,o=>o.value));
    assert.deepEqual(await order(picker),['','claude','codex','agy','cursor','local']);
    for(const agent of agents){
      const response=page.waitForResponse(r=>r.url().includes('agent='+agent)&&r.url().includes('/recent?'));
      await picker.selectOption(agent);
      await response;
      await page.locator('.side-history [data-key="recent:id-'+agent+'"]').waitFor();
      assert.deepEqual(await keys(),['recent:id-'+agent,...agent==='cursor'?['term:7']:[]]);
    }
    await page.locator('[data-rfilt="live"]').click();
    await picker.selectOption('local');
    assert.deepEqual(await keys(),['recent:id-local']);
    await picker.selectOption('cursor');
    assert.deepEqual(await keys(),['term:7']);
    await page.reload();
    await picker.waitFor();
    assert.equal(await picker.inputValue(),'cursor');
    assert.equal(await page.locator('[data-rfilt="live"]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-rfilt=""]').click();
    await page.reload();
    await picker.waitFor();
    assert.equal(await page.locator('[data-rfilt=""]').getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>{state.termsTab='recent';return select({kind:'terms'});});
    const full=page.locator('#view [data-session-agent]');
    assert.equal(await full.inputValue(),'cursor');
    assert.deepEqual(await order(full),await order(picker));
    await full.selectOption('local');
    assert.equal(await picker.inputValue(),'local');
    await picker.selectOption('agy');
    assert.equal(await full.inputValue(),'agy');
    const menu=page.locator('[data-session-menu]');
    await menu.press('Enter');
    const group=page.getByRole('menuitemcheckbox',{name:'프로젝트별 묶기',exact:true});
    assert.equal(await group.isChecked(),false);
    await group.click();
    assert.equal(await page.evaluate(()=>state.termGroupByProject),true);
    await menu.press('Enter');
    assert.equal(await group.isChecked(),true);
    await group.click();
    assert.equal(await page.evaluate(()=>state.termGroupByProject),false);
    await picker.selectOption({label:'필터 해제'});
    assert.equal(await full.inputValue(),'');
    assert.deepEqual(errors,[]);
    console.log('PASS provider, active, restore, menu');
  }finally{await browser.close();await fixture.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
