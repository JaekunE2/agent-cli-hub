'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const digest=s=>[...require('node:crypto').createHash('sha256').update(s).digest()];
async function check(){
  const staged=process.env.HUB_NATIVE_DEV==='0'&&process.env.HUB_STAGED_CHECK;
  if(!staged)return scenario();
  // Installed servers read the manifest beside runtime, regardless of their data folder.
  const path=require('node:path');
  const assets=require('../../scripts/native-check-assets.cjs');
  assets.staged(staged);
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'integrity-test-'));
  try{
    const root=path.join(tmp.path,'payload');
    fs.cpSync(staged,root,{recursive:true,force:false,errorOnExist:true});
    process.env.HUB_STAGED_CHECK=root;
    await scenario(root);
  }finally{
    process.env.HUB_STAGED_CHECK=staged;
    tmp.remove();
  }
}
const scenario=rootDir=>require('./phase-fixture.cjs')(()=>{},async({server,dir,open})=>{
  const inspect=async()=>(await server.api('system/verify-integrity')).json();
  const dev=await inspect();
  a.equal(dev.ok,true);
  a.ok(dev.checked>=3);
  const base=rootDir||dir;
  const file=base+'/integrity.json';
  const manifest=rootDir?JSON.parse(fs.readFileSync(file,'utf8')):[];
  if(rootDir){a.equal(dev.mode,'installed');a.equal(dev.checked,manifest.length)}
  manifest.push(['runtime.js',digest('v1')],['panel.css',digest('ui')]);
  fs.writeFileSync(file,JSON.stringify(manifest));
  for(const width of [1280,390]){
    fs.writeFileSync(base+'/runtime.js','v1');
    fs.writeFileSync(base+'/panel.css','ui');
    const page=await open(width);
    await page.evaluate(()=>select({kind:'appearance',focusSection:'system'}));
    await page.click('#btnHubCheck');
    const root=page.locator('[data-hi-root]');
    await root.getByText(/무결성 정상/).waitFor();
    a.match(await root.innerText(),/설치 모드/);
    fs.writeFileSync(base+'/runtime.js','v2');
    fs.unlinkSync(base+'/panel.css');
    const r=await inspect();
    a.deepEqual(r.modified,['runtime.js']);a.deepEqual(r.missing,['panel.css']);
    const again=()=>page.click('[data-hi-recheck]');
    await again();
    await root.getByText('runtime.js').waitFor();
    a.match(await root.innerText(),/panel\.css/);
    a.match(await root.innerText(),/복구/);
    a.equal(r.restartPending,false);
    a.match(r.runningHash,/^[a-f0-9]{64}$/);
    a.equal(r.diskHash,r.runningHash);
    a.equal(r.audit.scope,'payload');
    a.doesNotMatch(await root.innerText(),/재시작 필요/);
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.click('[data-hi-update]');
    await page.locator('#sgHubUpdate').waitFor();
    console.log('PASS clean, modified, missing, no spurious restart and recovery link',width);
  }
});
check().catch(e=>{console.error(e);process.exitCode=1});
