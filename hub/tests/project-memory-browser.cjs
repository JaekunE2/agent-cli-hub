'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
(async()=>{
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'memory-ui-'));
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',title:'Demo',agent:'codex',status:'idle',exited:null,cwd};
  const memory=require('../project-memory')(path.join(cwd,'Vault'));
  const sent=[], errors=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true;};
    const p=url.pathname;
    if(p==='/api/overview')return json({terms:[term],consoles:[],live:[]});
    if(p==='/api/transcript')return json({messages:[{role:'assistant',text:'일정 테스트 완료'}],rev:1,total:1,size:1,cwd});
    if(p==='/api/term/read')return json({ok:true,status:'idle',lines:[]});
    if(!['/api/project-memory','/api/term/new','/api/term/send'].includes(p))return false;
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):null;
    if(p==='/api/project-memory')return json(await memory(body));
    sent.push(body);
    return json({id:'91',startedAt:42,ok:true});
  });
  const browser=await chromium.launch();
  try {
    for(const [i,kind] of ['codex','claude','agy'].entries()){
      const page=await browser.newPage({viewport:{width:[1280,390,320][i],height:780}});
      page.setDefaultTimeout(4500);
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await page.locator('.msg.assistant').first().hover();
      await page.click('[data-memory-mi]');
      const box=page.locator('.drw-panel').last();
      assert.equal(await box.locator('textarea').inputValue(),'일정 테스트 완료');
      await box.locator('[data-save]').click();
      await box.locator('textarea').evaluate(el=>{el.value='';});
      await box.locator('.crow').first().click();
      await page.waitForFunction(()=>document.querySelector('.drw-panel textarea').value==='일정 테스트 완료');
      assert(await box.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await box.locator('select').selectOption(kind);
      await box.locator('[data-next]').fill('검토만');
      await box.locator('[data-start]').click();
      await page.waitForSelector('[data-start]',{state:'detached'});
      const launch=sent.shift(), message=sent.shift();
      assert.equal(launch.kind,kind);
      assert.equal(launch.cwd,cwd);
      assert.equal(message.expectedStartedAt,42);
      assert.match(message.text,/일정 테스트 완료/);
      assert.match(message.text,/검토만/);
      await page.evaluate(()=>select({kind:'appearance'}));
      await page.waitForFunction(()=>document.querySelector('[data-memory-path]')?.textContent.includes('bytes'));
      await page.click('#sgMemory button');
      assert.match(await page.textContent('[data-memory-size]'),new RegExp((i+1)+'개'));
      assert.deepEqual(errors,[]);
      console.log('PASS',kind);
      await page.close();
    }
  } finally {await browser.close();await app.close();await fs.rm(cwd,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
