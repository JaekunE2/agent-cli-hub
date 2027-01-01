'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=()=>require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true),
  app=>require('./w1-visual-pty.cjs')(app,async spawn=>{
    const {post,data:{id,cli}}=app;
    const sessionId=id(1),meta={agent:'codex',sessionId};
    const active=await spawn(meta),shared=await spawn(meta);
    const close=async({id,startedAt},deleteSessionId,status=200)=>{
      const response=await post('term/close',{id,startedAt,deleteSessionId});
      a.equal(response.status,status);
      return response.json();
    };
    await close(active,id(2),409);
    a.equal((await post('recent/hide',{id:sessionId})).status,409);
    a.ok(fs.existsSync(cli));
    await shared.exit();
    // Rust refuses the entire close when a sibling still uses the same session.
    const blocked=await close(shared,sessionId,409);
    a.ok(blocked.skipped&&!blocked.deletedSessionId);
    a.ok(fs.existsSync(cli));
    await active.exit();
    a.equal((await close(shared)).ok,true);
    a.ok(fs.existsSync(cli));
    const missing=await spawn({...meta,sessionId:id(2)});
    await missing.exit();
    const result=await close(missing,id(2));
    a.ok(result.historyError&&!result.deletedSessionId);
    a.ok(fs.existsSync(cli));
    a.equal((await close(active,sessionId)).deletedSessionId,sessionId);
    a.ok(!fs.existsSync(cli));
  }));
