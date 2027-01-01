'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(dir=>{
  const vaultDir=path.join(dir,'vault');
  const put=(file,body)=>{
    const p=path.join(vaultDir,file);
    fs.mkdirSync(path.dirname(p),{recursive:true});
    fs.writeFileSync(p,typeof body==='string'?body:JSON.stringify(body));
  };
  put('manifest.json',{autoLoad:false,skills:{sample:{enabled:true,sources:['claude'],targets:['local']}}});
  put('skills/sample/SKILL.md','---\nname: sample\ndescription: A simple example\n---\n# Sample');
  put('mcp/servers.json',{fixture:{source:'codex',enabled:true,targets:['local'],command:'unused',env:{API_KEY:'fixture-private'}}});
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}));
},async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(()=>select({kind:'vault',tab:'skills'}));
    await p.locator('#vCheckEnvBar').getByText(/오류 40 예방/).waitFor();
    for(const kind of ['skill','mcp']){
      if(kind==='skill')await p.locator('[data-v-skill=sample] summary').first().click();
      else await p.locator('[data-vtab=mcp]').click();
      const toggle=p.locator('[data-v-sw='+kind+']');
      await toggle.focus();
      await p.keyboard.press('Enter');
      const dlg=p.locator('dialog.hub-confirm[open]');
      await dlg.waitFor();
      const text=await dlg.textContent();
      a.match(text,kind==='mcp'?/출처 codex.*환경 변수 1개/:/출처 claude.*필수 MCP/);
      a.doesNotMatch(text,/fixture-private|API_KEY/);
      a.ok(await dlg.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
      await dlg.getByRole('button',{name:'변경 저장'}).click();
      const expected=width===1280?'false':'true';
      await p.locator('[data-v-sw='+kind+'][aria-pressed='+expected+']').waitFor();
      a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    }
    console.log('PASS skill/MCP version, origin, permissions and save',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
