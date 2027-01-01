'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const tasks=[{id:'main',title:'상위 작업',stage:'planned'}];
  for(const id of ['c','b','a']){
    const done=id!=='c';
    tasks.push({id,title:'작업 '+id,parentId:'main',stage:done?'done':'review',
      reviewStatus:done?'approved':'error',lastRun:{startedAt:1,endedAt:2,runId:'private'}});
  }
  const projects=[{id:'sample',name:'협업 결과',cwd:dir,agent:'codex',termIds:[],revision:3,tasks}];
  fs.writeFileSync(path.join(dir,'data','projects.json'),JSON.stringify({projects,links:{}}));
},async fixture=>{
  const {open}=fixture;
  const race=await require('./project-children-api.cjs')(fixture);
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>openProject('sample','board'));
    await p.locator('button[data-edit=main]').click();
    const summary=p.locator('[data-child-results]');
    await summary.waitFor();
    a.equal(await summary.count(),1);
    a.match(await summary.textContent(),/완료 보고 2건 · 실패 1건/);
    const child=p.locator('button[data-drw-open-sub=c]');
    a.match(await child.textContent(),/실행 또는 검증 실패/);
    a.doesNotMatch(await child.textContent(),/private/);
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await child.focus();
    await p.keyboard.press('Enter');
    await p.locator('button[data-drw-open-sub=main]').waitFor();
    await p.keyboard.press('Escape');
    await p.evaluate(id=>openProject(id,'board'),race);
    await p.locator('button[data-edit=main]').click();
    await summary.waitFor();
    a.equal(await summary.count(),1);
    a.match(await summary.textContent(),/완료 보고 2건 · 실패 1건/);
    a.match(await child.textContent(),/실행 또는 검증 실패/);
    console.log('PASS parent summary, failed evidence and keyboard navigation',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
