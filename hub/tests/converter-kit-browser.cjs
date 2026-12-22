const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const kit=require('../convert-kit');
(async()=>{
  let image;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname==='/office-editor.js'){await require('../office-bundle')(req,res);return true}
    if(url.pathname==='/api/artifact-file'){res.end(image);return true}
    if(url.pathname!=='/api/converter-kit')return false;
    await kit(req,res,url,(r,status,data)=>r.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data)));
    return true;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>console.log(e.message.slice(0,130)));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>viewApps());
    await p.locator('.app-tile-main').filter({hasText:'F_Converter'}).click();
    await p.locator('[data-task=jelly]').click();
    await require('./shelf-check.cjs').categories(p.frameLocator('#view iframe'));
    image=await p.screenshot();
    await p.getByLabel('원본 파일').setInputFiles({name:'example.png',mimeType:'image/png',buffer:image});
    await p.locator('[data-task=filee]').click();
    await p.getByLabel('저장 형식',{exact:true}).selectOption('bmp');
    await p.getByText('변환하기',{exact:true}).click();
    await p.getByText('변환 완료 · BMP').waitFor();
    const dl=p.waitForEvent('download');
    await p.locator('#view a[download]').click();
    assert.equal(require('fs').readFileSync(await (await dl).path()).toString('ascii',0,2),'BM');
    console.log('PASS Filee PNG to BMP');
    await require('./converter-drop.cjs')(p,image);
    const labels=await p.evaluate(()=>HubPlugins.artifactActions({name:'example.png'}).map(a=>a.label));
    assert.deepEqual(labels.filter(s=>/F_Converter|Filee|Jellykit|파일 변환/.test(s)),['F_Converter']);
    await p.evaluate(()=>HubPlugins.artifactActions({name:'example.png'}).find(a=>a.label==='F_Converter').open({name:'example.png'},'/api/artifact-file?session=demo'));
    const dlg=p.getByRole('dialog',{name:'F_Converter'});
    await dlg.locator('[data-task="filee"]').click();
    await dlg.getByText('example.png',{exact:true}).waitFor();
    assert.equal(await dlg.locator('input[type=file]:visible').count(),0);
    await dlg.getByLabel('형식 검색').fill('bmp');
    assert.equal(await dlg.locator('select option[value=bmp]').count(),1);
    await dlg.getByLabel('저장 형식',{exact:true}).selectOption('bmp');
    await dlg.getByText('변환하기',{exact:true}).click();
    await dlg.getByText('변환 완료 · BMP').waitFor();
    const save=dlg.getByText('산출물에 사본 저장');
    await p.waitForFunction(()=>!document.querySelector('dialog[open] .dlg-foot button').disabled);
    await dlg.locator('[data-task="jelly"]').click();
    const resize=p.frameLocator('dialog iframe[title="크기 조절"]');
    await resize.locator('main section[data-tool="image/image-resizer"]').filter({hasText:'example.png'}).waitFor();
    assert.equal(await resize.locator('body>header').isVisible(),false);
    assert.equal(await dlg.getByText('분할',{exact:true}).count(),0);
    await dlg.getByText('전체 도구',{exact:true}).click();
    const frame=p.frameLocator('dialog iframe[title="Open Jellykit"]');
    await require('./shelf-check.cjs')(p,frame);
    assert.equal(await save.isVisible(),false);
    await dlg.locator('[data-task="quick"]').click();
    assert.equal(await save.isDisabled(),true);
    console.log('PASS F_Converter artifact handoff and stale result reset');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
