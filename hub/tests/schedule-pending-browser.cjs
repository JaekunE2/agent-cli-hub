'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const id=randomUUID();
function seed(cwd){
  fs.writeFileSync(cwd+'/codex.cmd','@echo off\r\nexit /b 0\r\n');
  const target={cli:'codex',cwd,accountId:'default'};
  const item={id,name:'종료 확인',prompt:'fixture',revision:1,state:'paused',target,nativeFolder:true,
    trigger:{kind:'interval',everyMinutes:60}};
  const when=n=>new Date(Date.now()-n*3600000).toISOString();
  const runs=Array.from({length:53},(_,i)=>({
    id:randomUUID(),scheduleId:id,scheduleRevision:1,targetSnapshot:target,nativeDelivery:true,trigger:'timer',
    createdAt:when(i),slotAt:when(i),finishedAt:when(i),status:'skipped',reason:'HELD'
  }));
  Object.assign(runs[0],{reason:'MISFIRE_SKIPPED',missedFromAt:when(2),missedThroughAt:when(1)});
  Object.assign(runs[1],{status:'succeeded',reason:null});
  Object.assign(runs[52],{status:'interrupted',reason:'WORKER_UNCERTAIN'});
  fs.writeFileSync(cwd+'/data/schedules.json',JSON.stringify({schemaVersion:1,seq:1,manualRequests:{},schedules:[item],runs}));
}
async function test({open,server}){
  const simultaneous=await Promise.all(Array.from({length:8},()=>server.api('schedules/'+id+'/runs')));
  for(const reply of simultaneous){
    a.equal(reply.status,200);
    a.equal((await reply.json()).confirmation.reason,'WORKER_UNCERTAIN');
  }
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>select({kind:'schedules'}));
    const run=p.locator('[data-schedule-action="run"]');
    await run.waitFor();
    a.ok(await run.isDisabled());
    await p.locator('[data-schedule-action="history"]').click();
    const confirm=p.locator('[data-confirm-ended]');
    await confirm.waitFor();
    const filter=kind=>p.locator('[data-run-filt="'+kind+'"]').click();
    await filter('skipped');
    await p.locator('.schedule-runs').getByText(/누락 구간/).waitFor();
    await p.locator('.schedule-runs .sch-run-details summary').nth(1).click();
    await p.locator('.schedule-runs .structured-tool-detail:visible').first().waitFor();
    await filter('succeeded');
    a.equal(await p.locator('[data-run-id]').count(),1);
    await filter('failed');
    await confirm.press('Enter');
    if(width===1280){
      await p.keyboard.press('Escape');
      await confirm.waitFor();
    }else{
      await p.locator('dialog.hub-confirm button[value="ok"]').click();
      await confirm.waitFor({state:'detached'});
      await p.keyboard.press('Escape');
      await p.locator('[data-schedule-action="run"]:enabled').waitFor();
    }
    console.log('PASS',width,'hold, missed interval, filters and pending confirmation beyond page 1');
  }
}
require('./phase-fixture.cjs')(seed,test,{schedules:true}).catch(e=>{console.error(e);process.exitCode=1});
