'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
require('./phase-fixture.cjs')(dir=>{
  const save=(name,data)=>fs.writeFileSync(path.join(dir,'data',name+'.json'),JSON.stringify(data));
  const tasks=['ready','failed','verified'].map(id=>({id,title:'검증 '+id,stage:id==='ready'?'planned':'done',
    lastOutput:id==='ready'?'':'완료했습니다. All tests pass.'}));
  save('projects',{projects:[{id:'sample',name:'검증 기록',cwd:dir,agent:'codex',termIds:[],revision:3,tasks}],links:{}});
  const st=fs.statSync(dir,{bigint:true});
  const binding={source:dir,path:dir,key:process.platform==='win32'?dir.toLowerCase():dir,identity:st.dev+':'+st.ino};
  save('workspace-contexts',{schemaVersion:1,trustRevision:1,trustedFolders:[{id:'ok',binding}]});
  const file='button.test.cjs',body="require('node:test')('check',()=>{})";
  fs.writeFileSync(path.join(dir,file),body);
  const version=crypto.createHash('sha256').update(body).digest('hex');
  save('verification-runs',['verified','failed'].map(task=>({
    id:task,group:task,kind:'behavior',project:'sample',task,workspace:dir,version,path:file,
    createdAt:Date.now(),criteria:{behavior:'버튼 입력'},status:task==='verified'?'pass':'fail',
    failureOrigin:task==='failed'?'introduced':undefined
  })));
},async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>openProject('sample','board'));
    for(const [id,label] of [['ready','검증 준비'],['failed','결과 보고 · 미검증'],['verified','검증 통과']]){
      const b=p.locator('button[data-edit='+id+']');
      await b.focus();
      await p.keyboard.press('Enter');
      const tier=p.locator('[data-evidence-tier]');
      await tier.waitFor();
      a.equal(await tier.textContent(),label);
      a.equal(await p.locator('[data-completion-warning]').isVisible(),id==='failed');
      if(id==='failed')a.match(await p.locator('[data-failure-origin]').textContent(),/통과 후 발생/);
      a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
      await p.keyboard.press('Escape');
      await tier.waitFor({state:'detached'});
    }
    console.log('PASS proof tiers and false-completion warning',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
