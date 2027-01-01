'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./update-installed-release.cjs')(async(data,seen)=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    const en=lang==='en';
    await require('./phase-fixture.cjs')(dir=>{
      fs.writeFileSync(dir+'/package.json','{"version":"0.9.0"}');
      a.equal(fs.existsSync(dir+'/data/hub-update.json'),false);
    },async({open,server})=>{
      for(const width of [1280,390]){
        const p=await open(width),l=s=>p.locator(s),writes=[];
        p.on('request',r=>{
          if(r.method()==='POST'&&r.url().includes('/system/update/'))writes.push(new URL(r.url()).pathname);
        });
        await p.evaluate(()=>select({kind:'appearance',focusSection:'hub-update'}));
        const check=l('#hubUpdCheckBtn');
        await check.focus();
        const response=p.waitForResponse(r=>r.url().endsWith('/api/system/update/check'));
        await p.keyboard.press('Enter');
        const value=await (await response).json();
        a.equal(value.error,null);
        a.equal(value.available.updateAsset.name,data.name);
        a.equal(value.available.desktopAsset.name,data.setup.name);
        a.equal(value.capabilities.apply,false);
        a.equal(value.capabilities.rollback,false);
        a.equal(value.available.audit.hasManifestAsset,true);
        a.equal(value.preflight.isGitRepo,false);
        a.match(seen.at(-1),/^\/repos\/JaekunE2\/agent-cli-hub\/releases\/latest$/);
        a.ok(await l('#hubUpdApplyBtn').isDisabled());
        for(const {name,hash,file} of [data,data.setup]){
          const row=l('.hub-upd-asset').filter({hasText:name});
          await row.waitFor();
          a.equal(await row.locator('[data-hub-upd-copy-sha]').getAttribute('data-hub-upd-copy-sha'),hash);
          const chooser=p.waitForEvent('filechooser');
          await row.locator('[data-upd-verify]').press('Enter');
          await (await chooser).setFiles(file);
          const expected=en?'Ready for manual installation':'수동 설치 대기';
          await row.locator('[data-upd-result]').filter({hasText:expected}).waitFor({timeout:20000});
          a.ok(await row.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
        }
        a.deepEqual(writes,['/api/system/update/check']);
        const state=await (await server.api('system/update')).json();
        a.equal(state.pending,true);
        a.equal(state.local.version,'0.9.0');
        console.log('PASS installed check, local file and pending without install',lang,width,data.size,data.setup.size);
      }
    });
  }
  a.equal(seen.length,4);
}).catch(e=>{console.error(e);process.exitCode=1});
