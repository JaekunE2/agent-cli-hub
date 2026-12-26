'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'auto-wiki-'));
  const projects=require('../projects')(path.join(baseDir,'projects.json'));
  const project=projects.save({name:'Team',agent:'codex',autoModel:true,model:'saved-model',
    cwd:baseDir,goal:'Check',termIds:[],tasks:[]});
  const routes=require('../routes-sessions').createSessionRoutes({baseDir,projects});
  let reads=0,sends=0;
  const app=await require('./browser-fixture')(projects,async(u,req,res)=>{
    if(u.pathname==='/api/overview'){
      res.end(JSON.stringify({terms:[],consoles:[],live:[],features:{projectWiki:true,projectWikiV2:true,projectAutoModel:true}}));
      return true;
    }
    if(u.pathname==='/api/projects/leader'&&req.method==='POST')sends++;
    if(u.pathname!=='/api/project-wiki')return;
    reads++;
    return routes.handleSessionRoutes(u.pathname,u,req,res,async()=>{
      let raw='';for await(const c of req)raw+=c;
      return JSON.parse(raw);
    },(_,status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data))},()=>true);
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [1280,360]){
      const p=await b.newPage({viewport:{width,height:820},hasTouch:width<500});
      p.setDefaultTimeout(5000);
      p.on('pageerror',e=>console.error(e.message));
      const count=reads;
      await p.goto(app.url+'/?t=fixture#projects:'+project.id+':board');
      await p.click('#projectMore');
      assert.equal(reads,count);
      await p.getByRole('menuitem',{name:'프로젝트 위키'}).click();
      if(width===1280){
        await p.click('[data-note-mode]');
        await p.fill('.group-note-editor','hello wiki');
        await p.click('[data-note-save]');
      }
      await p.locator('.group-note-preview').getByText('hello wiki').first().waitFor();
      await p.click('[data-note-use]');
      assert.match(await p.inputValue('#projectLeaderInput'),/> hello wiki/);
      assert.equal(sends,0);
      await p.reload();
      await p.click('#projectMore');
      await p.getByRole('menuitem',{name:'목표 · 설계 수정'}).click();
      const wiki=p.locator('input[name=useWiki]');
      await wiki.locator('xpath=ancestor::details').locator('summary').first().click();
      assert.equal(await wiki.isChecked(),width===360);
      await wiki.setChecked(width===1280);
      await p.click('.pj-project-options > summary');
      const auto=p.locator('input[name=autoModel]');
      assert.equal(await auto.isChecked(),width===1280);
      assert.equal(await p.isVisible('[data-manual-model]'),width===360);
      await auto.uncheck();
      await p.waitForSelector('[name=modelPick]');
      assert.equal(await p.inputValue('[name=model]'),'saved-model');
      await auto.check();
      assert.ok(await p.isVisible('[data-auto-hint]'));
      if(width===1280)await auto.uncheck();
      await p.locator('dialog.pj-dialog').getByRole('button',{name:'저장',exact:true}).click();
      await p.locator('dialog.pj-dialog').waitFor({state:'detached'});
      const saved=projects.getProject(project.id);
      assert.equal(!!saved.autoModel,width===360);
      assert.equal(saved.model,'saved-model');
      assert.equal(!!saved.useWiki,width===1280);
      console.log(width,'ok');
    }
  }finally{
    await b.close();await app.close();
    fs.rmSync(baseDir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
