'use strict';
const a=require('node:assert/strict');
module.exports=async({p,l,hit,key,choose,data,touch,check})=>{
  const button='[data-session-git-open]',panel=l('[data-git-panel]');
  const writes=[];
  p.on('request',r=>{
    if(r.method()!=='GET'&&new URL(r.url()).pathname.startsWith('/api/git/'))writes.push(r.method());
  });
  const branch=name=>p.waitForFunction(name=>document.querySelector('.pg-ref b')?.textContent.endsWith(name),name);
  await choose(data.b);
  await hit(button);await branch('second');
  const picker=l('[data-gr-repo-pick]');
  a.equal(await picker.inputValue(),data.other);
  await check(p,'git');
  await p.evaluate(()=>{window.copyText=text=>window.qaBranch=text});
  await hit('[data-gr-copy=branch]');
  a.equal(await p.evaluate(()=>window.qaBranch),await l('.pg-ref b').textContent());
  await hit('[data-gr-tree]');
  const dir='[data-dir] summary';
  for(const n of [1,2]){await hit(dir);a.equal(await p.locator('[data-gr-file]:visible').count(),n)}
  await hit('[data-gr-file]');
  a.ok(await l('[data-gr-step="-1"]').isDisabled());
  await hit('[data-gr-step="1"]');
  await p.waitForFunction(()=>document.querySelector('[data-gr-diff-file]').textContent.includes('second.js'));
  a.ok(await l('[data-gr-step="1"]').isDisabled());
  await l('[data-gr-wrap]').check();
  await l('[data-gr-diff-pre].wrap').waitFor();
  await hit('[data-gr-diff-close]');
  await l('[data-gr-diff-box]').waitFor({state:'hidden'});
  await l('[data-gr-tab=changes]').focus();
  await key('ArrowRight');await key('Enter');await l('[data-gr-graph]').waitFor();
  await key('ArrowLeft');await key('Enter');await l('[data-gr-file]').waitFor();
  await picker.selectOption(data.cwd);await branch('first');
  await picker.selectOption(data.other);await branch('second');
  await hit('[data-gr-refresh]');
  await l('[data-gr-refresh]:enabled').waitFor();
  await branch('second');
  a.equal(await p.locator('[data-gr-stage]:enabled,[data-gr-commit]:enabled').count(),0);
  await key('Escape');await panel.waitFor({state:'detached'});
  for(const id of [data.a,data.b]){
    await choose(id);await hit(button);await branch(id===data.a?'first':'second');
    await hit('[data-drw-close]');await panel.waitFor({state:'detached'});
  }
  a.deepEqual(writes,[]);
  console.log('PASS Git');
};
