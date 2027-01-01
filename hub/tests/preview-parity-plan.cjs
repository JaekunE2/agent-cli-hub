'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

module.exports=async({p,q,cwd,lab})=>{
  const config=cwd+'/.hub-preview.json';
  fs.writeFileSync(config,JSON.stringify({entry:'web/main.cjs',env:{APP_TITLE:'internal'}}));
  for(const f of ['package.json','package-lock.json'])fs.writeFileSync(cwd+'/'+f,'{}');
  let opened=0;
  // Block accidental execution even if the confirmation regresses.
  await p.route('**/api/preview',r=>{
    if(r.request().postDataJSON()?.op!=='open')return r.fallback();
    opened++;
    return r.abort();
  });
  await lab();
  await p.getByLabel('Node 요청 처리 파일').waitFor();
  a.equal(await q('[name=entry]').inputValue(),'web/main.cjs');
  a(await q('[name=install]').isChecked());
  await q('[data-start] button').click();
  await p.locator('.hub-confirm [value=cancel]').click();
  await p.locator('.hub-confirm').waitFor({state:'detached'});
  a.equal(await q('[data-views] img').count(),0);
  a(!fs.existsSync(cwd+'/node_modules'));
  await p.keyboard.press('Escape');
  await p.locator('.preview-lab').waitFor({state:'detached'});
  a.equal(opened,0);
  fs.unlinkSync(config);
};
