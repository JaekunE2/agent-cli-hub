'use strict';
const a=require('node:assert/strict');

module.exports=async function checkRecent(p,cwd,post){
  const rejected='/home/qa/failed',cancelled='/home/qa/cancelled';
  const dirs=()=>p.locator('#nRemoteCwdList option').evaluateAll(nodes=>nodes.map(n=>n.value));
  const open=async()=>{
    await p.evaluate(()=>{openNewTermDrawer('',null,'codex')});
    await p.selectOption('#nRemoteHost','work');
    await p.waitForFunction(()=>document.querySelector('#nRemoteStatus')?.textContent.includes('Codex: ✓'));
  };
  await p.waitForSelector('#nRemoteCwd',{state:'detached'});
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await open();
  a.equal((await dirs()).filter(path=>path===cwd).length,1);
  a.equal(await p.locator('[data-gsrv-fav-pick]').count(),0);
  await p.route('**/api/term/new',r=>r.fulfill({json:{error:'테스트 연결 실패'}}),{times:1});
  await p.fill('#nRemoteCwd',rejected);
  const rejectedRequest=p.waitForResponse(r=>r.url().endsWith('/api/term/new'));
  await p.click('#nOk');
  a.equal((await rejectedRequest).request().postDataJSON().remoteCwd,rejected);
  await p.waitForSelector('#nOk:enabled');
  await p.fill('#nRemoteCwd',cancelled);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#nRemoteCwd',{state:'detached'});
  await open();
  const paths=await dirs();
  a.ok(paths.includes(cwd)&&!paths.includes(rejected)&&!paths.includes(cancelled));
  await p.selectOption('#nRemoteHost','sftp');
  a.ok(!(await dirs()).includes(cwd));
  await p.locator('#nRemoteStatus').filter({hasText:'SFTP'}).waitFor();
  a.ok((await p.innerText('#nRemoteStatus')).includes('SSH'));
  await p.keyboard.press('Escape');
  for(const id of ['sftp','sftp-err']){
    const result=await (await post('remote-cli/probe',{id,force:true})).json();
    a.equal(result.ok,false);
    a.equal(result.errorCode,'sftp_only');
    a.ok(!JSON.stringify(result).includes('HIDDEN-FIXTURE-MARK'));
  }
};

module.exports.seed=dir=>{
  const fs=require('node:fs');
  fs.mkdirSync(dir+'/System32/OpenSSH',{recursive:true});
  // Winsock resolves its local loopback provider under the child process's SystemRoot.
  fs.copyFileSync(process.env.SystemRoot+'/System32/mswsock.dll',dir+'/System32/mswsock.dll');
  require('node:child_process').execFileSync('rustc',['hub/tests/mock-ssh.rs','-o',dir+'/System32/OpenSSH/ssh.exe'],{
    env:{...process.env,TEMP:dir,TMP:dir},windowsHide:true
  });
  fs.writeFileSync(dir+'/config.json',JSON.stringify({gpu:{servers:['denied','sftp','sftp-err'].map(id=>({id,ssh:'qa@'+id+'.invalid'}))}}));
};
