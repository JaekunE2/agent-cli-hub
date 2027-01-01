'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const phase=require('./phase-fixture.cjs');
const old=new Date(Date.now()-10*86400000);
function seed(dir){
  const blocked=path.join(dir,'dist','build-'+'e'.repeat(32));
  fs.mkdirSync(blocked,{recursive:true});
  const file=path.join(blocked,'private.key.tmp');
  fs.writeFileSync(file,'keep');
  for(const p of [file,blocked])fs.utimesSync(p,old,old);
  return file;
}
phase(seed,async({dir,data,open,post})=>{
  for(const width of [1280,390]){
    const rel='dist/build-'+String(width).padStart(32,'0');
    const root=path.join(dir,rel),file=path.join(root,'sample.tmp');
    fs.mkdirSync(root,{recursive:true});fs.writeFileSync(file,'stale');
    for(const p of [file,root])fs.utimesSync(p,old,old);
    const route='system/storage/temp';
    assert.equal((await post(route,{path:rel,confirm:true})).status,409);
    assert.equal((await post(route,{path:'../'+rel,confirm:true})).status,409);
    assert.equal((await post(route,{}, {'x-forwarded-for':'10.0.0.2'})).status,403);
    const p=await open(width);
    await p.evaluate(()=>openSandboxDialog(document.body,''));
    const key=k=>p.keyboard.press(k),dialog=p.locator('[data-local-sandbox]');
    await dialog.locator('[data-omh-optin] summary').focus();
    await key('Enter');await key('ArrowDown');
    const check=dialog.locator('[data-omh-storage-check]');
    await check.focus();await key('Enter');
    const clean=dialog.locator('[data-clean]');
    await clean.waitFor();
    assert.equal(await clean.count(),1);
    assert.ok((await dialog.locator('.omh-guidance').innerText()).includes('2건'));
    assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await clean.focus();await key('Enter');
    const modal=p.locator('dialog.hub-confirm');
    await modal.waitFor();
    assert.ok((await modal.innerText()).includes(rel));
    await key('Escape');await modal.waitFor({state:'detached'});
    assert.ok(fs.existsSync(file));
    await clean.focus();await key('Enter');await modal.waitFor();
    await key('Tab');await key('Enter');
    await p.getByText(/정리 완료 · 파일 1개/).waitFor();
    assert.ok(!fs.existsSync(root)&&fs.existsSync(data));
    assert.ok(await check.evaluate(b=>b===document.activeElement));
    await key('Escape');
    console.log('PASS stale warning, cancel, confirm, protected file, remote denied',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
