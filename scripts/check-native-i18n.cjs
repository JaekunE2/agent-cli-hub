'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const start=require('./native-server-fixture.cjs');

async function run(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-i18n-'));
  const key=require('node:crypto').randomUUID();
  const prevLang=process.env.ACH_LANG;
  fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx',mode:0o600});
  require('./native-ui-fixture.cjs')(dir,false);

  // Seed requests plugin UI with an overlay that overrides a base en.json key.
  const reqDir=path.join(dir,'plugins','requests');
  fs.mkdirSync(path.join(reqDir,'i18n'),{recursive:true});
  fs.copyFileSync(path.resolve('hub/plugins/requests/ui.js'),path.join(reqDir,'ui.js'));
  const reqDict=JSON.parse(fs.readFileSync(path.resolve('hub/plugins/requests/i18n/en.json'),'utf8'));
  const overlayValue='New request (plugin overlay)';
  reqDict['새 요청']=overlayValue;
  fs.writeFileSync(path.join(reqDir,'i18n','en.json'),JSON.stringify(reqDict,null,2));

  process.env.ACH_LANG='en';
  const {port,stop,api}=await start(dir,key);
  try{
    const base='http://127.0.0.1:'+port;
    const r=await fetch(base+'/?t='+key);
    assert.equal(r.status,200);
    const cookie=r.headers.get('set-cookie').split(';')[0];
    const get=(u,headers={})=>fetch(base+u,{headers:{cookie,...headers}});

    // 1. HTML lang and translated UI text
    const html=await r.text();
    assert(html.includes('<html lang="en"'),'Expected <html lang="en"> in GET /');
    assert(html.includes('Loading session...'),'Expected translated UI text in GET /');
    assert(!html.includes('세션 불러오는 중…'),'Unexpected raw Korean UI text in GET /');

    // 2. Plugin asset with its own i18n/en.json overlay
    const pluginRes=await get('/plugins/requests/ui.js');
    assert.equal(pluginRes.status,200,'Expected /plugins/requests/ui.js to be served');
    const pluginJs=await pluginRes.text();
    assert(pluginJs.includes(`<strong>${overlayValue}</strong>`),'Expected plugin i18n overlay in /plugins/requests/ui.js');
    assert(!pluginJs.includes('<strong>새 요청</strong>'),'Unexpected raw Korean plugin label in /plugins/requests/ui.js');

    // 3. API JSON error translated from hub/i18n/en.json
    const errRes=await api('code/file?cwd='+encodeURIComponent(dir)+'&path='+encodeURIComponent('../.token'));
    assert.equal(errRes.status,403);
    const errJson=await errRes.json();
    assert.equal(errJson.error,'Files outside the workspace cannot be accessed.');

    console.log('Native i18n checks passed: HTML, plugin overlay, API JSON error');
  }finally{
    if(prevLang===undefined)delete process.env.ACH_LANG;else process.env.ACH_LANG=prevLang;
    await stop(true);
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

run().catch(e=>{console.error(e);process.exitCode=1});
