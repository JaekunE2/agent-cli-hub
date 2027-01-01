'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const vaultDir=path.join(dir,'vault');
  const skill=path.join(vaultDir,'skills','demo');
  fs.mkdirSync(skill,{recursive:true});
  fs.writeFileSync(path.join(skill,'SKILL.md'),'---\nname: demo\ndescription: >\n  Test a multiline\n  description\n---\n# Heading');
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}));
  fs.writeFileSync(path.join(dir,'data','local-llm-servers.json'),JSON.stringify([
    {id:'fixture',label:'테스트 서버',url:'http://127.0.0.1:1/v1',protocol:'openai',models:['demo']}
  ]));
},async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    const runner=p.locator('#vCheckRunner');
    const visit=async()=>{
      await p.evaluate(()=>select({kind:'vault',tab:'skills'}));
      await p.locator('#vCheckEnvBar').getByText(/오류 40 예방/).waitFor();
    };
    await visit();
    for(const mode of ['cli','api']){
      const saved=p.waitForResponse(r=>r.url().endsWith('/vault/skill-check/config'));
      await runner.selectOption(mode);
      a.equal((await saved).status(),200);
      await p.reload();
      await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
      await visit();
      a.equal(await runner.inputValue(),mode);
    }
    const skill=p.locator('[data-v-skill=demo]');
    await skill.locator('summary').first().click();
    const go=skill.locator('[data-v-evaluate]').first();
    await go.focus();
    await p.keyboard.press('Enter');
    const report=skill.locator('[data-ai-report]');
    await report.getByText(/테스트 서버/).waitFor();
    await report.getByRole('button',{name:'취소'}).click();
    a.equal(await report.isVisible(),false);
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    const toggle=skill.locator('[data-v-sw=skill]');
    await toggle.click();
    const dialog=p.getByRole('dialog',{name:'demo 변경 확인'});
    await dialog.waitFor();
    a.match(await dialog.textContent(),/현재 설정[\s\S]*버전[\s\S]*출처[\s\S]*적용 대상[\s\S]*변경 후/);
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    a.equal(await toggle.getAttribute('aria-pressed'),'true');
    await p.locator('[data-vtab=skills]').focus();
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Escape');
    console.log('PASS warning, saved CLI/API selection, scoped preview and cancel',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
