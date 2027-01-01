'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const phase=require('./phase-fixture.cjs');
const seed=dir=>{
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\necho called>>"%~dp0started.txt"\r\nexit /b 0\r\n');
  const target={cli:'codex',cwd:dir,accountId:'default'};
  const schedules=['Prior','Next','Other'].map(name=>({id:randomUUID(),name,state:'paused',revision:1,
    nativeFolder:true,target,prompt:'fixture',trigger:{kind:'interval',everyMinutes:60}}));
  const at=new Date(Date.now()-60000).toISOString();
  const prior={id:randomUUID(),scheduleId:schedules[0].id,scheduleRevision:1,nativeDelivery:true,
    trigger:'manual',targetSnapshot:target,slotAt:at,createdAt:at,startedAt:at,finishedAt:at,
    status:'interrupted',reason:'WORKER_UNCERTAIN'};
  const file=dir+'/data/schedules.json';
  const runs=[prior,...[1,1,2].map(i=>({id:randomUUID(),scheduleId:schedules[i].id,scheduleRevision:1,
    trigger:'manual',targetSnapshot:target,slotAt:at,createdAt:at,status:'queued',startedAt:null,finishedAt:null}))];
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,seq:1,schedules,runs,manualRequests:{}}));
  return {read:()=>JSON.parse(fs.readFileSync(file)),prior,schedules};
};
async function run({data:{read,prior,schedules},dir,open,post},width){
  const page=await open(width,null,width===390);
  const item=schedules[0],route='schedules/'+item.id;
  const row=page.locator('.schedule-card').filter({hasText:'Prior'});
  const confirm=page.locator('[data-confirm-ended]');
  await page.evaluate(()=>select({kind:'schedules'}));
  await row.locator('[data-schedule-action=history]').click();
  await confirm.click();
  const queue=require('./schedule-parity-queued.cjs');
  const label=await queue.message(page);
  await page.locator('.hub-confirm [value=cancel]').click();
  a.deepEqual(read().runs[0],prior);
  a.equal(read().seq,1);
  const body={runId:prior.id,revision:1};
  a.equal((await post(route+'/confirm-ended',{...body,runId:randomUUID()})).status,409);
  a.equal((await post('schedules/'+schedules[1].id+'/run',{revision:1,requestId:randomUUID()})).status,409);
  await confirm.press('Enter');
  await page.locator('.hub-confirm [value=ok]').click();
  await confirm.waitFor({state:'detached'});
  await page.locator('.schedule-runs[aria-live=polite]').getByText(label,{exact:true}).waitFor();
  a.deepEqual(read().runs[0],{...prior,reason:'USER_CONFIRMED_END'});
  a.equal((await post(route+'/confirm-ended',body)).status,409);
  await queue({page,post,read,prior,schedules});
  a.equal(fs.existsSync(dir+'/started.txt'),false);
  console.log('PASS recovery cancel, block, stale id, confirm once, no replay',width);
}
(async()=>{for(const w of [1280,390])await phase(seed,f=>run(f,w),{schedules:true})})()
.catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
