'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  for(const css of ['styles','projects','components'])await p.addStyleTag({path:'hub/public/'+css+'.css'});
  await p.evaluate(()=>{
    window.esc=s=>{const e=document.createElement('span');e.textContent=String(s??'');return e.innerHTML;};
    window.api=async(url,{body}={})=>{
      if(!body)return mock;
      if(url==='/api/vault/sync/preview'){
        calls.push('preview');
        if(test==='slow')await new Promise(r=>window.finish=r);
        if(test==='error')throw Error('fixture unavailable');
        return {preview:{auto:true,proof:'one',serverProof:'two',profiles:{
          claude:{action:'create'},agy:{action:'keep'},codex:{action:'replace',backups:1,servers:[{name:'<b>demo</b>',transport:'stdio',action:'add'}]}}}};
      }
      if(url!=='/api/vault/sync')throw Error('unexpected route');
      calls.push(body);
      return {state:mock};
    };
  });
  for(const [test,width] of [['slow',360],['apply',360],['server',360],['error',1280],['old',1280]]){
    await p.setViewportSize({width,height:660});
    await p.evaluate(async mode=>{
      calls.length=0;window.test=mode;
      window.mock={harnessPreview:mode!=='old',mcps:[],rules:[],
        skills:mode==='apply'?Array.from({length:51},(_,i)=>({name:'skill'+i,path:'a'.repeat(320)})):[]};
      await viewVault();
      document.querySelector('#vDiagnostics').open=true;
    },test);
    await p.locator('#vSyncAllBtn').click();
    const d=p.locator('dialog.v-edit[open]'),btn=d.locator('.primary');
    await d.waitFor();
    if(test==='slow'||test==='error'){
      if(test==='error')await d.locator('.pj-error').filter({hasText:'fixture unavailable'}).waitFor();
      a.ok(await btn.isDisabled());
      await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
      if(test==='slow')await p.evaluate(()=>finish());
      a.deepEqual(await p.evaluate(()=>calls),['preview']);
      continue;
    }
    if(test==='server'){
      const check=d.locator('[data-mcp-option] input');
      a.equal(await check.isChecked(),false);
      a.match(await d.locator('[data-servers="codex"]').innerText(),/<b>demo<\/b> · 로컬 실행 · 추가/);
      await check.check();
    }
    if(test==='apply'){
      await d.locator('[data-guide="codex"]').filter({hasText:'원본 1개 백업'}).waitFor();
      a.ok(await d.evaluate(v=>v.scrollWidth<=v.clientWidth+1&&v.scrollHeight>v.clientHeight),'mobile overflow');
      await d.locator('[data-option] input').uncheck();
    }
    await btn.focus();await p.keyboard.press('Enter');
    await d.waitFor({state:'hidden'});
    const rows=await p.evaluate(()=>calls);
    if(test==='server'){a.equal(rows[1].serverProof,'two');continue}
    a.deepEqual(rows,test==='apply'?['preview',{clis:['claude','codex','agy'],partial:true,confirmed:true,proof:'one',autoUpdate:false}]:
      [{clis:['claude','codex','agy'],partial:true}]);
  }
};
