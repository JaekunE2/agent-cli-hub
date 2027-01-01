'use strict';
const assert=require('node:assert/strict');
module.exports=async(p,act)=>{
  const ready=()=>document.querySelector('[data-memory-refresh]')?.disabled===false;
  await p.waitForFunction(ready);
  assert.match(await p.locator('[data-memory-size]').textContent(),/ · 0개$/);
  let calls=0;
  await p.route(u=>u.origin===p.base&&u.pathname==='/api/project-memory',r=>{
    if(r.request().method()!=='GET')return r.fallback();
    calls++;
    return r.fulfill({json:{root:'D:/demo',bytes:1536,notes:7}});
  });
  const result=await act(p);
  if(!result.ok)return result;
  await p.waitForFunction(()=>document.querySelector('[data-memory-size]')?.textContent.endsWith(' · 7개'));
  await p.waitForFunction(ready);
  assert.equal(calls,1);
  assert.equal(await p.locator('[data-memory-path]').textContent(),
    'D:/demo · '+(1536).toLocaleString()+' bytes');
  result.events.push('memory-read');
  return result;
};
