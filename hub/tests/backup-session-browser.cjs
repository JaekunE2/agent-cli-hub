'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const run=require('./phase-fixture.cjs');
const {seedBackupArchive,seedHistoryAndGroups}=require('../../scripts/check-native-qa-sweep.cjs');
run(dir=>{
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\n"'+process.execPath+'" -e "setTimeout(()=>{},5500)"\r\n');
  const data=seedBackupArchive(dir,require('node:crypto').randomUUID());
  fs.unlinkSync(dir+'/data/session-backup.json');
  return {...data,previous:seedHistoryAndGroups(dir)(0)};
},async({dir,data:{folder,fileName:name,previous},server,post,open})=>{
  const file=path.join(folder,'Hub Session Backups',name), original=fs.readFileSync(file);
  const check=(action,folder)=>post('session/backup',{action,folder,name});
  a.equal((await check('list',folder+'/../')).status,409);
  a.equal((await check('list',folder+'/absent')).status,404);
  a.equal((await check('preview',folder)).status,200);
  const {lineage}=await (await check('seed',folder)).json();
  const backup={name,folder,verifiedSha256:lineage.verifiedSha256};
  a.equal((await post('drive/upload',{backup})).status,400);
  a.equal((await post('drive/upload',{backup:{...backup,confirmed:true}})).status,401);
  for(const width of [1280,390]){
    const page=await open(width);
    const restore=()=>page.evaluate(id=>select({kind:'recent',id},'chat'),previous);
    await page.waitForFunction(id=>!!recentSession(id),previous);
    await restore();
    const draft=page.locator('#view [data-chat-prompt]:visible').first();
    await draft.fill('기존 대화 초안 '+width);
    let launches=0,sends=0;
    page.on('request',r=>{
      if(r.url().endsWith('/api/term/new'))launches++;
      if(r.url().endsWith('/api/term/send'))sends++;
    });
    await page.evaluate(()=>openSettingsBackupDrawer());
    const click=s=>page.locator('['+s+']').click();
    await page.fill('#bkSessFolder',folder);
    await click('data-bk-sess-list');
    await click('data-bk-sess-open');
    await click('data-bk-sess-clear');
    a.equal(await draft.inputValue(),'기존 대화 초안 '+width);
    await click('data-bk-sess-seed');
    await click('data-bk-seed-start');
    await page.fill('[data-seed-cwd]',dir);
    await page.locator('[data-seed-new]').evaluate(el=>{el.click();el.click()});
    await page.waitForFunction(()=>document.querySelector('#view [data-chat-prompt]')?.value.includes('백업 복구 테스트 질문'));
    const value=await page.inputValue('#view [data-chat-prompt]');
    a.ok(!value.includes('sk-')&&!value.includes('비밀 메시지')&&value.includes(name));
    a.equal(launches,1);a.equal(sends,0);
    const t=await page.evaluate(()=>state.terms.find(t=>t.id===state.sel.id));
    const chat='transcript?id='+t.sessionId+'&termId=';
    a.equal((await (await server.api(chat+t.id)).json()).pending,true);
    a.equal((await server.api(chat+'unknown')).status,404);
    a.deepEqual(original,fs.readFileSync(file));
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await restore();
    await page.waitForFunction(v=>document.querySelector('#view [data-chat-prompt]')?.value===v,'기존 대화 초안 '+width);
    a.equal(launches,1);a.equal(sends,0);
    console.log('PASS preview, new draft only, prior draft and original intact',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
