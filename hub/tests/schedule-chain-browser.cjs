'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs');
const {seed,chain,follow}=require('./schedule-chain-fixture.cjs');

async function exercise(f,width){
  const {item,run,check}=await chain(f),touch=width===390;
  const p=await f.open(width,null,touch);
  await p.evaluate(()=>select({kind:'schedules'}));
  const b=await follow(p,item,'summary',touch);
  await follow(p,b,'verify',touch);
  await run();
  const first=['collect','summary'];
  const [source,failed]=await check(...first);
  a.equal(failed.parentRunId,source.id);
  a.equal(failed.reason,'APP_FAILED');
  const flow=p.locator('[data-flow]'),head=flow.locator('summary').first();
  await head.filter({hasText:/(실패·확인|Alerts) 1/}).waitFor();
  a.equal(await flow.count(),1);
  a.equal(await flow.locator('li.schedule-card').count(),3);
  await head.press('Enter');
  a.equal(await flow.locator('.schedule-card').first().isVisible(),false);
  await head.press('Enter');
  const row=flow.locator('li.schedule-card').filter({has:p.getByRole('heading',{name:'summary',exact:true})});
  await row.locator('[data-schedule-action=history]').click();
  const runs=p.locator('.schedule-runs');
  await runs.locator('.sch-issue').waitFor();
  a.match(await runs.innerText(),/한도|usage limit/i);
  a.doesNotMatch(await runs.textContent(),/private-marker/);
  await runs.locator('.sch-run-details summary').press('Enter');
  await runs.getByText('APP_FAILED',{exact:true}).waitFor();
  a.ok(await runs.evaluate(e=>e.scrollWidth<=e.clientWidth&&document.body.scrollWidth<=innerWidth));
  a.equal(await runs.locator('[data-retry-step]').count(),0);
  await run();
  const rows=await check(...first,...first,'verify');
  a.equal(rows[4].parentRunId,rows[3].id);
  const read=kind=>JSON.parse(fs.readFileSync(f.dir+'/data/'+kind+'.json','utf8'));
  const actual=read('app-runs').app.filter(r=>r.runId!=='old');
  const {runs:history}=await (await f.server.api('apps/app/runs')).json();
  a.doesNotMatch(JSON.stringify([rows,actual,history]),/private-marker|HTTP 429/);
  const summary=id=>history.find(r=>r.runId===id).errorSummary;
  a.match(summary(failed.id),/한도/);
  a.match(summary(rows[4].id),/입력 파일/);
  a.equal(summary('old'),summary(rows[4].id));
  a.equal(summary(rows[3].id),undefined);
  console.log('PASS',width,'follow-up draft, save, quota, redaction, unknown failure and success');
}
function prepare(dir){
  const old={runId:'old',appId:'app',actionId:'summary',status:'error',scheduled:true,errorSummary:'HTTP 429 private-marker'};
  fs.writeFileSync(dir+'/data/app-runs.json',JSON.stringify({app:[old]}));
  return seed(dir);
}
(async()=>{
  for(const width of [1280,390]){
    await scenario(prepare,f=>exercise(f,width),{schedules:true});
    await require('./schedule-chain-retry.cjs')(width);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
