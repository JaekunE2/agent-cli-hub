'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {unzipSync}=require(require.resolve('fflate',{paths:[__dirname,require('node:path').resolve(__dirname,'../node_modules/.office-editors')]}));
const seed=dir=>require('./phase-office-assets.cjs')(dir,'convert');
require('./phase-fixture.cjs')(seed,async({open})=>{
  for(const width of [1280,390,320]){
    const p=await open(width);
    await p.evaluate(()=>select({kind:'convert'}));
    const input=p.getByLabel('원본 파일');
    await input.waitFor({state:'attached'});
    const frame=p.frameLocator('iframe[title="파일 변환"]');
    const convert=async()=>{
      await frame.getByRole('button',{name:'변환하기'}).click();
      await frame.locator('output').filter({hasText:/완료|실패|없습니다/}).waitFor();
      a.match(await frame.locator('output').innerText(),/완료/);
      const dl=p.waitForEvent('download');
      await frame.locator('a[download]').click();
      return fs.readFileSync(await (await dl).path());
    };
    const image={name:'입력.png',mimeType:'image/png',buffer:await p.screenshot({clip:{x:0,y:0,width:240,height:120}})};
    await input.setInputFiles([image,image]);
    const pdf=await convert();
    a.equal(pdf.toString('ascii',0,4),'%PDF');
    const clear=async()=>{
      await p.getByRole('button',{name:'비우기',exact:true}).click();
      await p.getByRole('button',{name:/파일을 여기에/}).waitFor();
    };
    await clear();
    await input.setInputFiles({name:'병합.pdf',mimeType:'application/pdf',buffer:pdf});
    const pages=Object.values(unzipSync(await convert()));
    a.equal(pages.length,2);
    a.ok(pages.every(x=>x[0]===255&&x[1]===216));
    a.ok(await frame.locator('body').evaluate(el=>el.scrollWidth<=innerWidth));
    await clear();
    await input.setInputFiles(image);
    await frame.locator('select').first().selectOption('webp');
    a.equal((await convert()).toString('ascii',8,12),'WEBP');
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.close();
    console.log('PASS',width,'two images to PDF to two JPEGs, WebP, clear, download');
  }
}).catch(e=>{console.error(e);process.exitCode=1});
