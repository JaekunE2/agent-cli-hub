'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
function seed(cwd){
  const id=randomUUID(),sessionId=randomUUID(),at=new Date(Date.now()-60000).toISOString();
  const target={cli:'codex',cwd,accountId:'default',referenceDirs:[]};
  const item={id,name:'Archived chat',prompt:'fixture',state:'paused',revision:1,nativeFolder:true,target,
    trigger:{kind:'interval',everyMinutes:60}};
  const run={id:randomUUID(),scheduleId:id,scheduleRevision:1,sessionId,nativeDelivery:true,
    trigger:'manual',status:'succeeded',targetSnapshot:target,outputSummary:'Fixture summary',
    slotAt:at,createdAt:at,startedAt:at,finishedAt:at,exitCode:0};
  const file=cwd+'/data/schedules.json';
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,seq:1,schedules:[item],runs:[run],manualRequests:{}}));
  fs.mkdirSync(cwd+'/.codex/sessions',{recursive:true});
  const lines=[{type:'session_meta',payload:{cwd,id:sessionId}},
    {type:'response_item',timestamp:at,payload:{type:'message',role:'user',
      content:[{type:'input_text',text:'Archived test conversation'}]}}];
  fs.writeFileSync(cwd+'/.codex/sessions/rollout-'+sessionId+'.jsonl',lines.map(row=>JSON.stringify(row)).join('\n')+'\n');
  return {id,sessionId,run,file};
}
require('./phase-fixture.cjs')(seed,async f=>{
  const {sessionId,run,file}=f.data;
  const reconnect=require('./schedule-parity-reconnect.cjs');
  for(const [i,width] of [1280,390].entries()){
    const page=await f.open(width,reconnect.capture,width===390);
    await page.evaluate(()=>select({kind:'schedules'}));
    await reconnect.test(page,f,i+1);
    const history=page.locator('[data-schedule-action=history]');
    await history.press('Enter');
    const row=page.locator('.schedule-runs[aria-live=polite] [data-run-id="'+run.id+'"]');
    await row.locator('details summary').click();
    await row.getByText('Fixture summary',{exact:true}).waitFor();
    const link=row.locator('[data-schedule-session]');
    const hash='#recent:'+sessionId+':chat';
    a.equal(await link.getAttribute('href'),hash);
    await link.click();
    await page.waitForURL(url=>url.hash===hash);
    await page.getByText('Archived test conversation',{exact:true}).last().waitFor();
    a.deepEqual(JSON.parse(fs.readFileSync(file)).runs,[run]);
    await page.close();
    console.log('PASS missing runner, WebSocket reconnect, recorded result and conversation',width);
  }
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
