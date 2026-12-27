'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
(async()=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'hub-pair-')));
 const file=path.join(root,'note.txt');
 const projects={list:()=>[],hidden:()=>new Set()};
 const {handleProjectRoutes:route}=require('../routes-projects').createProjectRoutes({baseDir:root,config:{},projects});
 const codes=[];
 const app=await require('./browser-fixture')(projects,async(u,req,res)=>{
   if(!u.pathname.startsWith('/api/code/'))return false;
   const body=async r=>{
     const data=await require('node:stream/consumers').json(r);
     assert.ok(data.cwd===root&&data.path==='note.txt');
     return data;
   };
   const send=(_,code,data)=>{
     if(req.method==='POST')codes.push(code);
     res.writeHead(code,{'content-type':'application/json'}).end(JSON.stringify(data));
   };
   if(req.method==='GET'&&u.searchParams.get('cwd')!==root){send(res,400,{});return true}
   return route(u.pathname,u,req,res,body,send,()=>true);
 });
 let b;
 try {
  b=await chromium.launch({args:['--disable-gpu']});
  const disk=()=>fs.readFileSync(file,'utf8');
  fs.writeFileSync(file,'a\r\nb');
  const page=async width=>{
   const p=await b.newPage({viewport:{width,height:820},isMobile:width<700,hasTouch:width<700});
   p.setDefaultTimeout(6000);
   await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
   await p.waitForFunction(()=>booted&&state.sel.id==='2');
   await p.evaluate(async cwd=>{window.ed=HUB_CODE.open({cwd});await ed.openFile('note.txt')},root);
   return p;
  };
  const mobile=await page(360),pc=await page(1280);
  const save=async(p,v)=>{
    await p.locator('[data-cw-ta]').fill(v);
    await p.locator('[data-cw-save]').click();
  };
  const done=p=>p.waitForFunction(()=>!ed.isSaving()&&!ed.hasUnsaved());
  await save(pc,'PC\n첫 번째');
  await done(pc);
  assert.equal(disk(),'PC\r\n첫 번째');
  await save(mobile,'휴대폰\n둘');
  const confirm=mobile.locator('.hub-confirm [value=ok]');
  await confirm.waitFor();
  fs.writeFileSync(file,'바뀐 파일');
  await confirm.click();
  await mobile.waitForFunction(()=>!ed.isSaving()&&ed.hasUnsaved());
  assert.equal(disk(),'바뀐 파일');
  assert.equal(await mobile.locator('[data-cw-ta]').inputValue(),'휴대폰\n둘');
  await mobile.locator('[data-cw-save]').click();
  await confirm.click();
  await done(mobile);
  assert.equal(disk(),'휴대폰\r\n둘');
  await mobile.locator('[data-cw-history]').click();
  await mobile.locator('[data-history-restore]').click();
  await confirm.click();
  await mobile.waitForFunction(()=>document.querySelector('[data-cw-ta]').value==='바뀐 파일');
  assert.equal(disk(),'바뀐 파일');
  assert.deepEqual(codes,[200,409,409,409,200,200]);
  console.log('PASS editor conflict and restore');
 }finally{await b?.close();await app.close();fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
