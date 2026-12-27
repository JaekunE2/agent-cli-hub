'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {wait}=require('./side-hub-fixture.cjs');

(async()=>{
  const f=await require('./side-hub-process.cjs')({testGap:true});
  const {api,host,home}=f;
  try{
    const first=await f.boot();
    assert.deepEqual(first.terms,[]);
    console.log('side instance connected',f.url);
    const stamp=kind=>fs.statSync(path.join(f.cwd,'data','ui-cache',kind+'.pack'),{throwIfNoEntry:false})?.mtimeMs;
    await wait(()=>stamp('js') && stamp('css'));
    const jsAt=stamp('js'),cssAt=stamp('css');
    const page=await (await fetch(f.url)).text();
    const urls=[...page.matchAll(/(?:src|href)="(\/[^"]+\.(?:css|js)(?:\?[^"]*)?)"/g)].map(m=>m[1]);
    for(const kind of ['js','css']){
      const bundle=urls.find(u=>u.startsWith('/hub-bundle.'+kind+'?'));
      assert.ok(bundle,'missing '+kind+' bundle');
      assert.equal(new URL(bundle,f.url).searchParams.get('v'),first.uiRevision);
    }
    const source=fs.readFileSync(path.join(f.cwd,'public','index.html'),'utf8');
    const assets=[...source.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:css|js))"/g)].map(m=>m[1]);
    assert.ok(assets.length>90);
    urls.push(...assets);
    for(const u of urls){
      const r=await fetch(f.url+u);
      await r.body.cancel();
      assert.equal(r.status,200,u);
    }
    console.log('served assets',urls.length);
    const {t,req}=await require('./side-hub-client.cjs')(f);
    const native=(await host()).terms[0];
    assert.ok(t.id && t.pid && native,t.error);
    assert.equal(native.pid,t.pid);
    const send={id:t.id,expectedStartedAt:t.startedAt,submit:true,text:'echo accepted>>events.txt',
      deliveryId:require('node:crypto').randomUUID()};
    const log=path.join(home,'events.txt');
    const result=await api('term/send',send);
    assert.ok(result.ok,result.error);
    await wait(()=>fs.existsSync(log));
    const live=(await host()).terms[0];
    assert.ok(live.pid>0);
    await f.stop();
    fs.appendFileSync(path.join(f.cwd,'public','styles.css'),'/* new version */');
    const o=await f.boot();
    assert.notEqual(o.uiRevision,first.uiRevision);
    await wait(()=>stamp('css')>cssAt);
    assert.equal(stamp('js'),jsAt,'unchanged JS should survive both restarts');
    assert.equal(o.terms.length,1);
    const restored=o.terms[0];
    const info=(await wait(async()=>{
      const info=(await api('overview')).services.hub.recovery;
      return info?.apiAt && info?.ptyAt && info;
    }));
    assert.equal(info.ptyPid,o.services.ptyHost.pid);
    assert.equal(info.terminalCount,1);
    assert.equal(info.build,o.buildId);
    assert.equal(info.ptyNode,process.version);
    assert.equal(info.lostAt,undefined);
    assert.equal(restored.pid,live.pid);
    console.log('reattached, timestamp drift (ms)',restored.startedAt-t.startedAt);
    assert.equal(restored.startedAt,t.startedAt);
    assert.ok((await api('preview',{op:'history',term:t.id,startedAt:t.startedAt})).reports[0].video);
    const replay=await api('term/launch',req);
    assert.equal(replay.pid,t.pid);
    assert.equal((await api('term/new',req)).id,t.id);
    assert.equal((await host()).terms.length,1);
    assert.equal((await api('term/send',send)).replayed,true);
    assert.equal((await api('term/send',{...send,deliveryId:require('node:crypto').randomUUID()})).ok,true);
    await wait(()=>fs.readFileSync(log,'utf8').trim().split(/\r?\n/).length>=2);
    assert.deepEqual(fs.readFileSync(log,'utf8').trim().split(/\r?\n/),['accepted','accepted']);
    assert.ok(info.readyAt);
    await f.interruptTestStream();
    await host('/write',{id:t.id,data:'echo gap-output\r'});
    await wait(async()=> (await api('overview')).services.hub.recovery.ptyAt>info.ptyAt);
    assert.match((await api('term/stream?id='+t.id+'&hidden=1')).data,/gap-output/);
    console.log('PASS reconnect, missing output and delivery receipt');
  }finally{
    for(const t of (await host()).terms){
      assert.equal(t.meta.cwd,home);
      assert.equal(t.meta.cmd,'cmd.exe');
      if(t.exited===null)await host('/write',{id:t.id,data:'exit\r'});
    }
    await wait(async()=> (await host()).terms.every(t=>t.exited!==null));
    await f.close();
    assert.equal(path.dirname(home),require('node:os').tmpdir());
    fs.rmSync(home,{recursive:true,force:true,maxRetries:6});
  }
})().catch(e=>{console.error(e.message,e.stack.split('\n').find(s=>s.includes('side-hub-')));process.exitCode=1;});
