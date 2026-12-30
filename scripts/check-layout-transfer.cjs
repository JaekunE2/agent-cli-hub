'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const fixture=require('../hub/tests/browser-fixture');
const {chromium}=require('../hub/node_modules/playwright');
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'hub-layout-'));
const api=require('../hub/routes-workspace-prefs').createWorkspacePrefs({baseDir:dir});
let old=true;
(async()=>{
 const app=await fixture({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
   if(u.pathname!=='/api/ui-prefs')return;
   return api.handle(u.pathname,u,req,res,async()=>{
     let body='';for await(const c of req)body+=c;
     const input=JSON.parse(body);
     if(old)delete input.desktopLayout;
     return input;
   },(_,status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))});
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  p.setDefaultTimeout(9000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted);
  await p.evaluate(()=>{
    localStorage.setItem('ach-font','mono');
    localStorage.setItem('ach-side-width','332');
    localStorage.setItem('ach.dockOrder.v1','["chat","term"]');
    localStorage.setItem('unrelated','omit');
    openSettingsBackupDrawer();
  });
  const download=p.waitForEvent('download');
  await p.click('[data-bk-layout]');
  const file=await (await download).path();
  assert(!fs.readFileSync(file,'utf8').includes('unrelated'));
  old=false;
  await p.setInputFiles('[data-bk-file]',{name:'hub-layout.json',mimeType:'application/json',buffer:fs.readFileSync(file)});
  await p.click('[data-bk-apply]');
  await p.waitForFunction(()=>document.querySelector('[data-bk-status]').textContent.includes('저장 완료'));
  assert.equal(api.loadUiPrefs().desktopLayout['ach-side-width'],'332');
  await p.evaluate(()=>localStorage.setItem('ach-side-width','301'));
  await p.click('[data-bk-layout]');
  await p.waitForFunction(()=>document.querySelector('[data-bk-status]').textContent.includes('저장했습니다'));
  assert.equal(api.loadUiPrefs().desktopLayout['ach-side-width'],'301');
  console.log('Layout export, import and local snapshot passed');
 }finally{await b.close();await app.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
