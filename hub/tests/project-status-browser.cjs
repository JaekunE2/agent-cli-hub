'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const scenario = require('./phase-fixture.cjs');

function seed(dir) {
  const task = (id, title, fields = {}) => ({ id, title, stage: 'planned', after: [], detail: '', termId: '', ...fields });
  const now = Date.now();
  const worker = task('worker', 'Filter feed', { stage: 'doing', termId: '9', writePaths: ['feed.js'],
    checks: ['[feed.js] Empty filters', '[feed.js] Sort order', 'Integration'],
    lastRun: { termId: '9', agent: 'codex', source: 'task', startedAt: now - 9000 },
    nativeActivity: { active: 2, observed: 3, done: 1, peak: 3 },
    scopeAlert: { file: 'src/server.js' },
    earlyReview: [{ startedAt: now - 1000, items: [{ id: 1 }] },
      { startedAt: now - 4000, finishedAt: now - 2000, ok: true, items: [{ id: 2 }] }] });
  const p = { id: 'demo', name: 'Feed', termIds: [], cwd: dir, agent: 'codex', goal: 'Filters',
    autopilot: true, nativeChecks: true, earlyChecks: true, maxConcurrent: 1, tasks: [
      worker, task('ask', 'Review query', { stage: 'doing', reviewStatus: 'awaiting-input',
        timeline: [{ at: now - 1000, phase: 'reply-queued' }] }),
      task('api', 'API'), task('spec', 'List contract', { parentId: 'api' }),
      task('app', 'Build view', { after: ['spec'] }),
    ] };
  // Keep the simulated running task in the browser. Native detail lookups use idle tasks.
  const idle={id:p.id,name:p.name,cwd:dir,agent:p.agent,termIds:[],
    tasks:p.tasks.map(t=>task(t.id,t.title))};
  require('node:fs').writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[idle],links:{}}));
  return p;
}
async function run({open,data:p}, language) {
  const page = await open(1440, async page => {
    await page.route(u=>u.pathname==='/api/projects',r=>r.fulfill({json:{projects:[p]}}));
    await page.route(u=>u.pathname==='/api/preview',r=>r.fulfill({json:{messages:[]}}));
    await page.route('**/api/overview', r => r.fulfill({json:{
      terms:[{id:'9',agent:'codex',status:'busy',exited:null,title:'Feed',cwd:p.cwd,
        startedAt:Date.now()-10000,projectTask:{projectId:p.id,taskId:'worker'}}],
      features:{projectExecutionV3:true,projectApiTasks:true}
    }}));
  });
  assert.equal(await page.getAttribute('html','lang'),language);
  await page.setViewportSize({width:1440,height:980});
  await page.evaluate(()=>openProject('demo','board'));
  await require('./project-status-assertions.cjs')(page,language,path);
  await page.close();
}
(async () => {
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    await scenario(seed,fixture=>run(fixture,lang));
  }
  console.log('PASS live status and prerequisite links ko/en');
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
