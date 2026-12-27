'use strict';
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');
require('./window-pane-fixture')(async(p,log,open)=>{
  log.windows.length=1;
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NkYGAwAgAAgwAzn5fIXwAAAABJRU5ErkJggg==';
  const records=[],frame='e'.repeat(24);
  const {handleSessionRoutes}=createSessionRoutes({
    baseDir:__dirname,config:{},terms:new Map(),
    helperCall:async({previous})=>previous===frame?{ok:true,frame,unchanged:true}:{ok:true,frame,png}
  });
  log.shot=async route=>{
    const req=route.request(),url=new URL(req.url()),response={};
    const res={
      writeHead(status,headers){Object.assign(response,{status,headers})},
      end(body){response.body=body}
    };
    await handleSessionRoutes(url.pathname,url,{method:'GET',headers:req.headers()},res,null,null,()=>true);
    records.push([response.status,response.body?.length||0]);
    return route.fulfill(response);
  };
  await open();
  const img=p.locator('.win-shot img').first();
  await p.waitForFunction(()=>document.querySelector('.win-shot img')?.naturalWidth);
  const first=await img.getAttribute('src');
  await p.locator('[data-w-auto]').uncheck();
  const reload=async()=>{
    const result=p.waitForResponse(r=>r.url().includes('/api/window/shot?'));
    await p.locator('[data-w-refresh]').click();
    await (await result).finished();
  };
  await reload();
  assert.equal(await img.getAttribute('src'),first);
  log.windows[0].pid++;
  await reload();
  await p.waitForFunction(old=>document.querySelector('img[data-hwnd]')?.src!==old,first);
  assert.deepEqual(records,[[200,Buffer.from(png,'base64').length],[304,0],[200,Buffer.from(png,'base64').length]]);
  assert.deepEqual(log.captures.map(c=>c.pid),['100','100','101']);
  log.windows[0].minimized=true;
  await p.locator('[data-w-refresh]').click();
  await p.locator('.win-shot-empty').waitFor();
  assert.equal(await p.locator('[data-win-zoom]').count(),0);
  const restore=p.locator('[data-win-focus]');
  assert.equal(await restore.count(),1);
  assert.equal(records.length,3);
  log.windows[0].minimized=false;
  await restore.click();
  await p.waitForFunction(()=>document.querySelector('.win-shot img')?.naturalWidth);
  assert.deepEqual(log.writes,[{hwnd:1,pid:101}]);
  assert.equal(records.at(-1)[0],200);
  console.log('PASS window API, unchanged frame, PID change and restore',records);
},1240,780).catch(e=>{console.error(e);process.exitCode=1});
