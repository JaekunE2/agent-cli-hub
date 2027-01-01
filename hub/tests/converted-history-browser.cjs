'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {seed,register}=require('./converted-history-fixture.cjs');
require('./phase-fixture.cjs')(seed,async ctx=>{
  const {data:{sid,log,file,folder},open,post,server}=ctx;
  const {run,pinId,input,convert}=await register(ctx);
  const original=fs.readFileSync(log),backups=path.join(folder,'Hub Session Backups');
  for(const width of [1280,390]){
    const p=await open(width);
    const enter=selector=>p.locator(selector).press('Enter');
    await p.waitForFunction(id=>recentSession(id),sid);
    const select=tab=>p.evaluate(([id,t])=>select({kind:'recent',id},t),[sid,tab]);
    await select('chat');
    const draft='남겨 둔 초안 '+width;
    await p.locator('#view [data-chat-prompt]:visible').first().fill(draft);
    await p.evaluate(id=>archiveSessionRecord(id),sid);
    await p.evaluate(()=>openArchivedSessions());
    await p.locator('[data-archive-restore]').waitFor();
    await p.locator('[data-backup] summary').click();
    await enter('[data-backup] [data-copy]:visible:enabled');
    await p.locator('[data-backup] form [role=status]').filter({hasText:'검증 완료'}).waitFor();
    await enter('[data-library] [data-list]');
    await p.locator('[data-library] [role=status]').filter({hasText:'백업 1개'}).waitFor();
    await enter('[data-library] [data-view]');
    await p.locator('[data-library] article').filter({hasText:'이전 보고서'}).waitFor();
    const names=fs.readdirSync(backups);
    a.equal(names.length,1);
    a.deepEqual(require('node:zlib').gunzipSync(fs.readFileSync(path.join(backups,names[0]))),original);
    if(width===390){
      await p.reload();
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>openArchivedSessions());
    }
    await enter('[data-archive-restore]');
    await enter('[data-archive-feedback] button');
    await p.waitForFunction(v=>document.querySelector('#view [data-chat-prompt]')?.value===v,draft);
    await select('files');
    const badge=p.locator('.artifact-open [data-evidence-tier]');
    await badge.filter({hasText:'검증 통과'}).waitFor();
    await select('chat');
    fs.writeFileSync(file,'[2]');
    a.equal((await convert()).status,409);
    a.equal((await post('transcript/verification',input)).status,409);
    a.equal(fs.readFileSync(file,'utf8'),'[2]');
    await select('files');
    await badge.filter({hasText:'미검증'}).waitFor();
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    fs.writeFileSync(file,'[1]');
    a.equal((await(await convert()).json()).pinId,pinId);
    const {items}=await(await server.api('artifacts?details=1&session='+sid)).json();
    a.equal(items.length,1);
    a.equal(items[0].verification.id,run.id);
    a.equal(items[0].verification.current,true);
    a.deepEqual(fs.readFileSync(log),original);
    console.log('PASS archive, backup, draft, pin and version',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
