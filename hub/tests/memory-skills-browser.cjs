'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir),vaultDir=path.join(dir,'vault');
  fs.mkdirSync(vaultDir);
  fs.mkdirSync(path.join(dir,'.codex','skills'));
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}),{flag:'wx'});
  return data;
},async({open,post,data})=>{
  async function api(cwd,enabled){
    const action=enabled===undefined?'auto-skills':'auto';
    const res=await post('project-memory',{action,cwd,enabled});
    a.equal(res.status,200,action);
    return res.json();
  }
  for(const cwd of [data.cwd,data.other])a.equal((await api(cwd,true)).skills,true);
  for(const width of [1280,390]){
    const [cwd,other]=width===390?[data.other,data.cwd]:[data.cwd,data.other];
    const p=await open(width,null,width===390);
    const q=s=>p.locator(s),mode=q('[data-skill-mode]'),launch=q('[data-skill-learning]');
    const en=await q('html').getAttribute('lang')==='en',esc=()=>p.keyboard.press('Escape');
    async function check(value){
      await q('[data-skill-refresh]:enabled').waitFor();
      a.equal(await mode.inputValue(),value);
      const state=await api(cwd);
      a.equal(state.mode,value);
      a.equal(state.vaultReady,true);
      a.deepEqual(state.items,[]);
      a.equal((await api(other)).mode,'off');
    }
    async function show(value){
      await p.evaluate(dir=>{openProjectMemory(dir)},cwd);
      await q('[data-skill-learning]:enabled').waitFor();
      await launch.press('Enter');
      await check(value);
      const drawer=q('.drw-panel').filter({has:mode});
      if(en)a.doesNotMatch(await drawer.innerText(),/[가-힣]/);
      a.equal(await drawer.locator('.drw-body').evaluate(e=>e.scrollWidth-e.clientWidth),0);
    }
    async function choose(value,answer,expected=value){
      await mode.selectOption(value);
      if(answer){
        const dialog=q('dialog.hub-confirm[open]');
        a.match(await dialog.innerText(),/Vault.*Codex.*Claude.*AGY/s);
        if(answer==='esc')await esc();
        else await dialog.locator('[value='+answer+']').click();
      }
      await check(expected);
    }
    await show('off');
    await choose('draft','cancel','off');
    await choose('draft','ok');
    await choose('auto','esc','draft');
    await choose('auto','ok');
    await esc();
    await mode.waitFor({state:'detached'});
    a.ok(await launch.evaluate(e=>e===document.activeElement));
    await esc();
    await launch.waitFor({state:'detached'});
    a.equal((await api(cwd,false)).enabled,false);
    await show('auto');
    a.equal((await api(cwd)).projectEnabled,false);
    a.deepEqual(await mode.evaluate(e=>[...e.options].map(o=>o.disabled)),[false,true,true]);
    await choose('off');
    await esc();
    console.log('PASS skill learning confirmation, persistence and project isolation',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
