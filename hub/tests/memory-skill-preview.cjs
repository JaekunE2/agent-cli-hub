'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pause=require('node:timers/promises').setTimeout;
const entry='private-page.html',text='PrivateInput77',expected='PrivateReceipt88';
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir),vaultDir=path.join(dir,'vault');
  fs.mkdirSync(vaultDir);
  fs.mkdirSync(path.join(dir,'.codex','skills'));
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}),{flag:'wx'});
  // Stage the isolated headless shell before the PTY's 18 s deadline starts.
  const chrome=path.dirname(path.dirname(require('playwright').chromium.executablePath()));
  const shell=path.basename(chrome).replace(/^chromium-/,'chromium_headless_shell-');
  a.match(shell,/^chromium_headless_shell-\d+$/);
  const engine=path.join(shell,'chrome-headless-shell-win64');
  fs.cpSync(path.join(path.dirname(chrome),engine),path.join(dir,'ms-playwright',engine),{recursive:true});
  a.ok(fs.statSync(path.join(dir,'ms-playwright',engine,'chrome-headless-shell.exe')).isFile());
  fs.writeFileSync(path.join(data.cwd,entry),`<!doctype html><input id="privateField">
    <button id="privateApply" onclick="if(document.querySelector('#privateField').value==='${text}')this.textContent='${expected}'">Apply</button>`);
  return data;
},ctx=>require('./memory-terminal.cjs')(ctx,async({sessionId,post,run})=>{
  const {terms}=await (await ctx.server.api('overview')).json();
  const {id:term,startedAt}=terms.find(t=>t.sessionId===sessionId);
  await run('auto',{enabled:true});
  const skills=body=>run('auto-skills',body);
  const {revision,items}=await skills({});
  a.equal(items.length,0);
  await skills({op:'set',mode:'auto',revision,confirmed:true});
  const res=await post('preview',{op:'scenario',term,startedAt,entry,expected,actions:[
    {type:'fill',selector:'#privateField',text},{type:'click',selector:'#privateApply'}
  ]});
  a.equal(res.status,200);
  const report=await res.json();
  a.equal(report.passed,true);
  a.deepEqual(report.devices.map(d=>[d.width,d.passed]),[[1280,true],[390,true]]);
  for(let i=0;i<80;i++){
    const state=await skills({});
    const item=state.items.find(t=>t.source==='browser'&&t.agent==='codex'&&t.status==='active');
    if(item){
      const {content}=await skills({op:'preview',id:item.id,revision:state.revision});
      a.ok(content.trim());
      a.doesNotMatch(content,/privateField|privateApply|PrivateInput77|PrivateReceipt88|private-page|preview\.invalid|https?:\/\//i);
      console.log('PASS verified browser steps activate a Codex skill without raw page data');
      return;
    }
    await pause(75);
  }
  a.fail('No active browser skill for Codex');
})).catch(e=>{console.error(e);process.exitCode=1});
