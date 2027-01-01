'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const run=require('./phase-fixture.cjs');
const recent=require('./remote-recent.cjs');
run(recent.seed,async({open,dir,post})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>{openNewTermDrawer('',null,'codex')});
    if(width===1280){
      await p.click('#nManageHosts');
      await p.click('[data-host-add]');
      await p.fill('[data-gsrv-in=name]','Work');
      await p.fill('[data-gsrv-in=ssh]','qa@work.invalid');
      await p.fill('[data-gsrv-in=workdir]','/home/qa');
      await p.click('[data-gsrv-save]');
    }else{
      await p.selectOption('#nRemoteHost','work');
    }
    await p.waitForFunction(()=>document.querySelector('#nRemoteStatus')?.textContent.includes('Codex: ✓'));
    await p.focus('[data-gsrv-browse]');
    await p.keyboard.press('Enter');
    await p.waitForSelector('[data-gsrv-ls-pick]');
    a.ok(await p.locator('.drw-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const list=p.waitForResponse(r=>r.url().endsWith('/api/remote-cli/ls'));
    await p.click('[data-gsrv-ls-go$="work folder"]');
    const target=await list;
    a.equal(target.request().postDataJSON().path,'/home/qa/work folder');
    a.equal((await target.json()).path,'/home/qa/work folder');
    await p.waitForSelector('[data-gsrv-ls-pick$="work folder"]');
    await p.keyboard.press('Enter');
    const cwd='/home/qa/work folder';
    a.equal(await p.inputValue('#nRemoteCwd'),cwd);
    await p.click('[data-gsrv-fav-add]');
    a.equal(await p.locator('#nRemoteCwdList option').last().getAttribute('value'),cwd);
    await p.click('[data-gsrv-fav-rm]');
    a.equal(await p.locator('#nRemoteCwdList option[value="/home/qa/work folder"]').count(),0);
    const reply=p.waitForResponse(r=>r.url().endsWith('/api/term/new'));
    await p.click('#nOk');
    const response=await reply;
    a.equal(response.status(),200);
    a.equal((await response.json()).remoteRun,true);
    a.equal(response.request().postDataJSON().remoteCwd,cwd);
    const file=dir+'/mock-session';
    for(let i=0;i<50&&!fs.existsSync(file);i++)await new Promise(done=>setTimeout(done,50));
    a.equal(fs.readFileSync(file,'utf8'),'started');
    fs.unlinkSync(file);
    await recent(p,cwd,post);
    console.log('PASS SSH check → folder → PTY',width);
  }
  const denied=await (await post('remote-cli/probe',{id:'denied'})).json();
  a.equal(denied.errorCode,'auth_failed');
  a.doesNotMatch(JSON.stringify(denied),/HIDDEN-FIXTURE-MARK/);
},{mockSsh:true}).catch(e=>{console.error(e);process.exitCode=1});
