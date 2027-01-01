'use strict';
const assert=require('node:assert/strict');
require('./remote-asset-parity-fixture.cjs')(async({p,width,hits,uiRevision,errors,dir})=>{
  const vault='**/vault.js?*',git='git-review-ui.js';
  assert.equal(hits('vault.js').length,0);
  assert.equal(hits(git).length,0);
  await p.route(vault,route=>route.abort(),{times:1});
  await p.evaluate(()=>select({kind:'vault'}));
  const retry=p.getByRole('button',{name:/다시 시도/});
  await retry.waitFor();
  assert.equal(hits('vault.js').length,1);
  assert.equal(errors.length,1);
  assert.match(errors[0],/^Failed to load resource: net::ERR_FAILED/);
  errors.shift();
  const gate=Promise.withResolvers();
  await p.route(vault,async route=>{
    await gate.promise;
    await route.continue();
  },{times:1});
  const pending=p.waitForRequest(vault);
  try{
    await retry.press('Enter');
    await pending;
    await p.evaluate(()=>select({kind:'home'}));
  }finally{gate.resolve()}
  const response=await (await pending).response();
  assert.equal(response.status(),200);
  await response.finished();
  await p.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('vault.js')));
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await p.evaluate(()=>state.sel.kind),'home');
  assert.equal(await p.locator('#vaultBody').count(),0);
  assert.equal(hits('api/vault').length,0);
  await p.evaluate(()=>select({kind:'vault'}));
  await p.waitForFunction(()=>document.querySelector('#vaultBody')?.textContent.trim().length>10);
  assert.equal(hits('vault.js').length,2);
  for(const u of hits('vault.js'))assert.equal(u.searchParams.get('v'),uiRevision);
  assert.equal(hits(git).length,0);
  await p.evaluate(async cwd=>{
    const host=document.createElement('div');
    document.body.append(host);
    await window.mountGitReviewPanel(host,{cwd});
  },dir);
  assert.equal(hits(git).length,1);
  assert.equal(hits(git)[0].searchParams.get('v'),uiRevision);
  console.log('PASS lazy retry, navigation and Git loader',width);
});
