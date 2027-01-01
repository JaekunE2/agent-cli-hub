'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const ids=[0,1].map(()=>require('node:crypto').randomUUID());
  const tasks=['a','b'].map(id=>({id,title:'검토 '+id,stage:'planned',after:[],writePaths:['src/item.rs']}));
  const projects=[{id:'sample',name:'협업 검증',cwd:dir,agent:'codex',termIds:[],revision:3,tasks}];
  const links={sample:{ids,tasks:{[ids[0]]:'a',[ids[1]]:'b'},agents:{[ids[0]]:'codex',[ids[1]]:'claude'}}};
  fs.writeFileSync(path.join(dir,'data','projects.json'),JSON.stringify({projects,links}));
  fs.writeFileSync(path.join(dir,'data','local-llm-settings.json'),'{"casOverlapGuard":true}');
  return ids;
},async({open,data,server})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>openProject('sample','collab'));
    const select=p.locator('[data-collab-claim-select=a]');
    await select.waitFor();
    await p.getByText('수정 예정 경로 겹침').first().waitFor();
    await select.selectOption(data[0]);
    await select.focus();
    await p.keyboard.press('Tab');
    a.equal(await p.evaluate(()=>document.activeElement.dataset.collabClaim),'a');
    await p.keyboard.press('Enter');
    const release=p.locator('[data-collab-release=a]');
    await release.waitFor();
    a.ok(await p.locator('[data-collab-claim=b]').isDisabled());
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await release.click();
    await select.waitFor();
    const result=await (await server.api('projects/sample/collab')).json();
    a.equal(result.taskBoard.tasks.a.owner,null);
    a.equal(result.taskBoard.tasks.a.revision,width===1280?3:5);
    const tab=p.locator('#project-tab-collab');
    await tab.focus();
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('Escape');
    console.log('PASS CAS keyboard, assignment, scope warning and release',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
