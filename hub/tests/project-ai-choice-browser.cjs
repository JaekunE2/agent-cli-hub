'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-choice-ui-'));
  const projects=require('../projects')(path.join(dir,'projects.json'));
  const project=projects.save({name:'Test',agent:'codex',autoModel:true,cwd:dir,goal:'Build',termIds:[],
    tasks:[{id:'a',kind:'dev',title:'Example',detail:'demo',stage:'planned',termId:'',after:[],
      aiChoice:{agent:'codex',model:'alpha',effort:'high',reason:'여러 모듈의 상태 일치 검증'}}]});
  const app=await require('./browser-fixture')(projects,(url,req,res)=>{
    if(url.pathname!=='/api/overview')return;
    res.end(JSON.stringify({terms:[],live:[],consoles:[],features:{projectAutoModel:true}}));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [1280,360]){
      const p=await browser.newPage({viewport:{width,height:800},hasTouch:width<500});
      p.setDefaultTimeout(5000);
      p.on('pageerror',e=>console.error(e.message));
      await p.goto(app.url+'/?t=fixture#projects:'+project.id+':board');
      const card=p.locator('.pj-task[data-task=a]');
      assert.match(await card.innerText(),/alpha/);
      await card.getByRole('button',{name:'Example',exact:true}).click();
      const choice=p.getByText('AI 선택 · alpha · 추론 high',{exact:true});
      await choice.click();
      await p.getByText('여러 모듈의 상태 일치 검증',{exact:true}).waitFor();
      assert.ok(await choice.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
      console.log(width,'ok');
    }
  }finally{await browser.close();await app.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
