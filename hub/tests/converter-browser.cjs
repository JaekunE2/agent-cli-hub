const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {unzipSync}=require(require.resolve('fflate',{paths:[__dirname,require('path').resolve(__dirname,'../node_modules/.office-editors')]}));
const serve=require('../office-bundle');
(async()=>{
  let png;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname==='/office-editor.js'){await serve(req,res);return true}
    if(url.pathname==='/api/artifact-file'){res.end(png);return true}
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:320,height:740}});
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>console.log(e.message.slice(0,110)));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    png=await p.screenshot();
    await p.locator('[data-see-apps]').evaluate(btn=>btn.click());
    await p.locator('[data-side-app-chip][data-key="convert"]').first().evaluate(btn=>btn.click());
    const f=p.frameLocator('iframe[title="파일 변환"]');
    const input=p.getByLabel('원본 파일');
    const image={name:'test.png',mimeType:'image/png',buffer:png};
    await input.setInputFiles([image,image]);
    const save=async()=>{
      await f.getByText('변환하기').click();
      await f.locator('output').filter({hasText:/완료|실패|없습니다/}).waitFor();
      assert.match(await f.locator('output').innerText(),/완료/);
      const wait=p.waitForEvent('download');
      await f.locator('a').click();
      return require('fs').readFileSync(await (await wait).path());
    };
    const pdf=await save();
    assert.equal(pdf.toString('ascii',0,4),'%PDF');
    await p.getByText('비우기',{exact:true}).click();
    await p.getByRole('button',{name:/파일을 여기에/}).waitFor();
    await input.setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:pdf});
    const pages=Object.values(unzipSync(await save()));
    assert.equal(pages.length,2);
    assert(pages.every(page=>page[0]===255&&page[1]===216));
    assert(await f.locator('body').evaluate(el=>el.scrollWidth<=innerWidth));
    await p.getByText('비우기',{exact:true}).click();
    await input.setInputFiles({name:'한글.csv',mimeType:'text/csv',buffer:Buffer.from('a,b\n1,"가,나"')});
    await f.locator('select').selectOption('csv-json');
    await f.getByText('실행',{exact:true}).click();
    const download=p.waitForEvent('download');
    await f.locator('a').click();
    assert.deepEqual(JSON.parse(require('fs').readFileSync(await (await download).path(),'utf8')),[{a:'1',b:'가,나'}]);
    await p.setViewportSize({width:1180,height:780});
    await p.evaluate(()=>select({kind:'home'}));
    const {folder}=require('./converter-folder.cjs');
    const saved=await folder(p);
    await p.locator('dialog').getByText(/result.png ×/).waitFor();
    assert.equal(await f.getByText(/끌어 놓으세요/).isVisible(),false);
    await f.locator('select').first().selectOption('webp');
    assert.equal((await save()).toString('ascii',8,12),'WEBP');
    await p.getByRole('button',{name:'산출물에 사본 저장'}).click();
    await p.getByText('산출물에 사본을 저장했습니다.').waitFor();
    await p.locator('dialog[open]').getByText('닫기').click();
    await p.locator('.acard').getByText('saved.webp',{exact:true}).waitFor();
    assert.equal(saved.bytes.toString('ascii',8,12),'WEBP');
    assert.equal(saved.pin.session,'demo');
    assert.equal(saved.pin.path,'D:/uploads/saved.webp');
    console.log('PASS image -> PDF -> JPG ZIP, artifact -> WebP');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
