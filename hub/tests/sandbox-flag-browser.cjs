'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const run=require('./phase-fixture.cjs');
(async()=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;
    await run(dir=>{
      fs.mkdirSync(dir+'/data',{recursive:true});
      const file=dir+'/data/local-llm-settings.json';
      fs.writeFileSync(file,JSON.stringify({windowsAclSandbox:'invalid',spillPruner:true}));
      return file;
    },async({open,data})=>{
      for(const width of [1280,390]){
        const page=await open(width);
        const panel=page.locator('[data-local-sandbox]');
        const option=panel.locator('[data-omh-key=windowsAclSandbox]');
        const badge=panel.locator('[data-omh-badge=windowsAclSandbox]');
        await page.evaluate(()=>openSandboxDialog(document.body,''));
        await panel.locator('[data-omh-optin] > summary').press('Enter');
        if(width===1280){
          await panel.locator('[data-omh-status]').filter({hasText:/명령 실행이 차단|blocks commands/}).waitFor();
          a.ok(await option.evaluate(e=>e.indeterminate));
          a.equal(JSON.parse(fs.readFileSync(data)).windowsAclSandbox,'invalid');
          await option.press('Space');
        }
        await badge.filter({hasText:lang==='en'?'Enabled':'설정 켜짐'}).waitFor();
        a.equal(await option.isChecked(),true);
        a.ok(await panel.locator('[data-omh-key=spillPruner]').isChecked());
        a.equal(JSON.parse(fs.readFileSync(data)).windowsAclSandbox,true);
        const detail=panel.locator('[data-omh-optin]');
        if(lang==='en')a.doesNotMatch(await detail.innerText(),/[가-힣]/);
        a.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
        await page.keyboard.press('Escape');
        await panel.waitFor({state:'hidden'});
        console.log('PASS invalid flag blocks, repair after explicit toggle',lang,width);
      }
    });
  }
})().catch(e=>{console.error(e);process.exitCode=1});
