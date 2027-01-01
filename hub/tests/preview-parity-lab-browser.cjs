'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
process.env.ACH_LANG='ko';
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';

function seed(dir){
  require('./app-verification-fixture.cjs')(dir);
  if(process.platform==='win32'){
    const cache=path.dirname(path.dirname(path.dirname(require('playwright').chromium.executablePath())));
    const name=fs.readdirSync(cache).filter(d=>/^ffmpeg-\d+$/.test(d)).sort().at(-1);
    a(name,'Playwright ffmpeg required for WebM');
    const dest=path.join(dir,'ms-playwright',name);
    fs.mkdirSync(dest);
    fs.copyFileSync(path.join(cache,name,'ffmpeg-win64.exe'),path.join(dest,'ffmpeg-win64.exe'));
  }
  const cwd=path.join(dir,'demo');
  fs.writeFileSync(cwd+'/tiny.css','body{margin:0}');
  fs.writeFileSync(cwd+'/index.html','<!doctype html><link rel="stylesheet" href="tiny.css"><main id="wrap"><button id="go" style="width:100%;height:100vh" onclick="this.textContent=42">Test</button></main>');
  return cwd;
}
require('./phase-fixture.cjs')(seed,async({open,data:cwd,post,errors})=>{
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    p.setDefaultTimeout(20000);
    const q=s=>p.locator('.preview-lab '+s);
    const lab=async(history=false)=>{
      await p.evaluate(history=>openPreviewLab({appId:'demo'},[],null,null,{history}),history);
      await q('[data-start]').waitFor();
    };
    const response=op=>p.waitForResponse(r=>r.url().endsWith('/api/preview')&&r.request().postDataJSON()?.op===op);
    const setup=response('setup');
    await lab();
    const info=await (await setup).json();
    a(info.ready&&info.record&&info.plan.entry==='index.html');
    await q('[name=keep]').check();
    await q('[name=record]').check();
    await q('[data-start] button').click();
    await q('[data-views] img').waitFor();
    const ctx={p,q,lab,cwd,response,errors};
    await require('./preview-parity-style.cjs')(ctx);
    await require('./preview-parity-resume.cjs')(ctx);
    await require('./preview-parity-observe.cjs')(ctx,post);
    await require('./preview-parity-plan.cjs')(ctx);
    a.deepEqual(errors,[]);
    console.log('PASS',width,'style, conflict, resume, busy, WebM, replay failure and recovery, Node cancellation');
  }
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/preview-parity-[\w-]+\.cjs:\d+/g));process.exitCode=1});
