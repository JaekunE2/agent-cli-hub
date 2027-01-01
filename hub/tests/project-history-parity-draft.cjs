'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs');
const tasks=['Design','Implement','Verify'].map((title,i)=>({
  id:'t'+i,title,detail:'fixture',after:i?['t'+(i-1)]:[],termId:'',stage:'planned'}));
async function test({open,server,data:cwd},width){
  const p=await open(width,async p=>{
    await p.route('**/api/projects/accounts?*',r=>r.fulfill({json:{accounts:[{id:'agy-a',label:'QA'}]}}));
    await p.route('**/api/projects/plan',r=>r.fulfill({json:{tasks}}));
    await p.route('**/api/fs/**',r=>r.fulfill({json:{targetInfo:{exists:true}}}));
  },width===390);
  await p.evaluate(()=>select({kind:'projects'}));
  await p.locator('#firstProject').click();
  const form=p.locator('dialog.pj-dialog[open]'),field=n=>form.locator('[name='+n+']').first();
  await field('cwd').fill(cwd);
  await field('name').fill('QA');
  await field('goal').fill('Design, implement and verify');
  await form.locator('.pj-project-options > summary').press('Enter');
  const agent=field('agent'),account=field('account');
  await agent.selectOption('agy');
  await field('mcpFallbackAgent').selectOption('codex');
  await account.selectOption('agy-a');
  await agent.selectOption('codex');
  await agent.selectOption('agy');
  a.equal(await account.inputValue(),'agy-a');
  const read=async()=>(await (await server.api('projects')).json()).projects;
  for(const goal of ['Design, implement and verify','Design, implement and verify the change']){
    await field('goal').fill(goal);
    a.equal(await form.locator('[data-plan-preview] li').count(),0);
    await form.locator('[value=generate]').click();
    await form.getByText('작업 흐름 초안 · 3개',{exact:true}).waitFor();
    a.equal((await read()).length,0);
  }
  await form.locator('.dlg-foot .primary').click();
  await form.waitFor({state:'detached'});
  const [saved]=await read();
  a.equal(saved.account,'agy-a');
  a.equal(saved.mcpFallbackAgent,'codex');
  a.equal(saved.goal,'Design, implement and verify the change');
  a.deepEqual(saved.tasks.map(t=>t.after),[[],['t0'],['t1']]);
  await require('./project-history-parity-flow.cjs')(p);
  a.deepEqual((await (await server.api('overview')).json()).terms,[]);
  console.log('PASS',width,'preview invalidation, fallback, account, dependencies and flow reload');
}
(async()=>{
  for(const width of [1280,390])await scenario(dir=>fs.mkdirSync(dir+'/work')||dir+'/work',f=>test(f,width));
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
