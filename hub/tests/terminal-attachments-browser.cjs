'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5500);
    const sent=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/upload?*',r=>r.fulfill({status:503,json:{error:'fixture'}}));
    await p.route('**/api/console/read?*',r=>r.fulfill({json:{ok:true,lines:['fixture']}}));
    await p.route('**/api/*/send',r=>{
      sent.push(r.request().postDataJSON().text);
      return r.fulfill({json:{ok:true}});
    });
    await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
    await p.click('[data-dock-toggle="term"]');
    for(const [index,id] of ['tin','inp'].entries()){
      if(index) await p.evaluate(()=>{
        state.consoles=[{id:55,title:'fixture',pids:[55]}];
        select({kind:'console',id:'55'},'term',true);
      });
      const field=p.locator('#'+id);
      await field.waitFor({state:'attached'});
      if(!index&&!await field.isVisible())await p.click('#tDockToggle');
      await p.locator('.fpick').first().setInputFiles({name:'a.txt',mimeType:'text/plain',buffer:Buffer.from('a')});
      await p.waitForSelector('[data-att-retry]');
      await field.fill('draft '+id);
      await field.press('Enter');
      assert.equal(await field.inputValue(),'draft '+id);
      assert.equal(sent.length,index);
      await p.click('[data-att-rm]');
      await field.press('Enter');
      await p.waitForFunction(id=>!document.getElementById(id).value,id);
      assert.equal(sent[index],'draft '+id);
    }
    assert.deepEqual(errors,[]);
    assert.equal(sent.length,2);
    console.log('PASS terminal and console keep text until failed upload removed');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
