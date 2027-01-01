'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const sample=Buffer.from('offline package fixture');
const sha256=require('node:crypto').createHash('sha256').update(sample).digest('hex');
const name='Agent-CLI-Hub-Update-9.2.0.zip';
async function run(lang){
process.env.ACH_LANG=lang;
const en=lang==='en';
await require('./phase-fixture.cjs')(dir=>{
  const updateAsset={name,sha256,size:sample.length};
  const available={name:'업데이트 검사',version:'9.2.0',tag:'v9.2.0',notes:'릴리스 변경 내역',
    updateAsset,manifestAsset:{name:'update-manifest.json'}};
  const audit={scope:'release-metadata',stage:'check'};
  fs.writeFileSync(dir+'/data/hub-update.json',JSON.stringify({available,audit}));
},async({open})=>{
  for(const width of [1280,390]){
    const page=await open(width);
    let writes=0;
    page.on('request',r=>{
      if(r.method()==='POST'&&r.url().includes('/system/update/'))writes++;
    });
    await page.evaluate(()=>select({kind:'appearance',focusSection:'hub-update'}));
    const l=s=>page.locator(s);
    const row=l('.hub-upd-asset');
    await row.waitFor();
    a.match(await row.innerText(),/Update-9\.2\.0\.zip/);
    a.match(await l('[data-update-audit]').innerText(),en?/Verify your download separately/:/별도로 검증/);
    a.ok(await l('#hubUpdApplyBtn').isDisabled());
    a.equal(await l('[data-hub-upd-copy-sha]').getAttribute('data-hub-upd-copy-sha'),sha256);
    const verify=l('[data-upd-verify]');
    a.equal(await verify.innerText(),en?'Verify download':'받은 파일 검증');
    for(const [buffer,status] of [
      [sample.subarray(0,3),en?'size mismatch':'크기가 다릅니다'],
      [Buffer.alloc(sample.length),en?'hash mismatch':'불일치'],
      [sample,en?'hash matches':'해시 일치']
    ]){
      const chooser=page.waitForEvent('filechooser');
      await verify.focus();await page.keyboard.press('Enter');
      await (await chooser).setFiles({name,mimeType:'application/zip',buffer});
      await l('[data-upd-result]').filter({hasText:status}).waitFor();
      a.ok(await row.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
    }
    a.equal(writes,0);
    console.log('PASS package metadata, size, wrong hash, matched hash and no update POST',width,lang);
  }
});
}
run('ko').then(()=>run('en')).catch(e=>{console.error(e);process.exitCode=1});
