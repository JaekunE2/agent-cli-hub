'use strict';
const assert=require('node:assert/strict');
const run=require('./window-pane-fixture');
async function check(p,log,open){
  const errors=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
  log.windows.length=1;
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NkYGAwAgAAgwAzn5fIXwAAAABJRU5ErkJggg==';
  // Same contract as lifecycle/windows/image.rs without capturing any real window.
  const tag='"1x1-'+ 'e'.repeat(24)+'"',body=Buffer.from(png,'base64');
  const records=[],requests=[];
  log.shot=route=>{
    const old=route.request().headers()['if-none-match'];
    requests.push(old);
    const unchanged=old===tag;
    const status=unchanged?304:200;
    const headers={etag:tag,'cache-control':'no-store'};
    records.push([status,unchanged?0:body.length]);
    return route.fulfill(unchanged?{status,headers}:{status,headers,contentType:'image/png',body});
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
  assert.deepEqual(requests,[undefined,tag,undefined,undefined]);
  assert.deepEqual(errors,[]);
  console.log('PASS unchanged frame, PID change and restore',p.viewportSize().width,records);
}
(async()=>{for(const width of [1280,390])await run(check,width,780)})()
  .catch(e=>{console.error(e);process.exitCode=1});
