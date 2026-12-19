'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {wait}=require('./side-hub-fixture.cjs');
const setup=require('./side-hub-process.cjs');

(async()=>{
  const app=await setup();
  try {
    const o=await app.boot();
    assert.match(o.uiRevision,/^[0-9a-f]{16}$/);
    const summary=await app.api('work-summary');
    assert.ok(summary.local && Array.isArray(summary.rows));
    assert.equal((await fetch(app.url+'/api/work-summary')).status,401);
    assert.equal(path.dirname(app.cwd),app.home);
    assert.match(path.basename(app.home),/^side-hub-/);
    const file=path.join(app.cwd,'public','app.js');
    const good=fs.readFileSync(file,'utf8');
    const get=async path=>(await fetch(app.url+path)).text();
    const page=await get('/');
    const before='/app.js?v='+o.uiRevision;
    assert.ok(page.includes(before));
    fs.writeFileSync(file,'function broken(');
    assert.ok((await get('/')).includes(before));
    assert.ok((await get(before))===good);
    await wait(async()=>(await app.api('overview')).services.hub.uiIssue?.includes('app.js'));
    fs.writeFileSync(file,good+'\n// next valid bundle');
    const next=await get('/');
    assert.ok(!next.includes(before));
    const fresh=await wait(async()=>{
      const v=await app.api('overview');
      return !v.services.hub.uiIssue && v.uiRevision!==o.uiRevision && v;
    });
    assert.equal((await get(before))===good,true);
    assert.match((await get('/app.js?v='+fresh.uiRevision)).slice(-23),/next valid bundle/);
    assert.equal(fresh.services.ptyHost.pid,o.services.ptyHost.pid);
    console.log('Isolated Hub: gated summary, held broken release, served last and current revisions, same PTY');
  } finally { await app.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
