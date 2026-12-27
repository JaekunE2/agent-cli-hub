'use strict';
const assert=require('node:assert/strict');
const { chromium }=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./browser-fixture');
(async()=>{
  const rows=[
    {kind:'schedules',id:'s',run:'r',title:'Collect',result:true,state:'succeeded'},
    {kind:'apps',id:'a',title:'<b>Summary</b>'+'LongTitle'.repeat(20),state:'error'},
  ].map(row=>({...row,at:Date.now()}));
  const apps=[{id:'a',name:'App',actions:[{id:'act',label:'Report'}]}];
  const suggestions=[{appId:'a',actionId:'act',title:'App',action:'Report',count:3,hour:9,minute:5,timeZone:'Asia/Seoul'}];
  const errors=[];
  const app=await fixture({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(req.method==='POST' && url.pathname==='/api/schedules')errors.push('unexpected save');
    const data={
      '/api/work-summary':{rows,suggestions,local:true},
      '/api/schedules':{items:[],seq:1,capabilities:{apps,cli:[],activateOnSave:true}},
    }[url.pathname];
    if(data){res.setHeader('content-type','application/json');res.end(JSON.stringify(data));return true;}
  });
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    for(const width of [1280,390]){
      const p=await browser.newPage({viewport:{width,height:810}});
      p.setDefaultTimeout(5000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?t=fixture');
      await p.keyboard.press('Control+Shift+i');
      await p.click('[data-ib-work]');
      await p.waitForSelector('[data-work]');
      assert.equal(await p.locator('[data-work] b').count(),0);
      assert.ok(await p.locator('.work-summary').evaluate(x=>x.scrollWidth<=x.clientWidth+1));
      await p.selectOption('[data-source]','error');
      assert.equal(await p.locator('[data-work]').count(),1);
      await p.selectOption('[data-source]','result');
      assert.ok(await p.isVisible('[data-timeline] a'));
      await p.click('[data-repeat] summary');
      await p.click('[data-suggest]');
      assert.equal(await p.inputValue('select[name=appActionId]'),'act');
      assert.equal(await p.isChecked('input[name=activate]'),false);
      assert.deepEqual(errors,[]);
      console.log('timeline, filters and unsaved schedule draft',width);
    }
  } finally {await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
