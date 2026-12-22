const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {tools}=require('../office/artifact-tools');
const {PDFDocument}=require('../office/artifact-deps').pdf;
const fs=require('node:fs');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname==='/office-editor.js'){await require('../office-bundle')(req,res);return true}
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:760}});
    p.setDefaultTimeout(10000);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>viewApps());
    await p.locator('.app-tile-main').filter({hasText:'F_Converter'}).click();
    const inputFiles=p.getByLabel('원본 파일');
    const f=p.frameLocator('#view iframe');
    const pdf=await PDFDocument.create();
    pdf.addPage([200,200]);
    const samples={pdf:await pdf.save(),png:await p.screenshot(),csv:'name,qty\n한글,5',json:'[{"key":1}]',txt:'a\nb\na'};
    for(const {id,input,max,ext} of tools){
      const key=input==='*'?'txt':input.split(' ')[0];
      const files=Array.from({length:max>1?2:1},(_,i)=>({name:i+'.'+key,mimeType:'application/octet-stream',buffer:Buffer.from(samples[key])}));
      await inputFiles.setInputFiles(files);
      await p.locator('[data-task="tools"]').click();
      await f.locator('select').selectOption(id);
      if(id==='pdf-extract')await f.getByPlaceholder('1,3-5').fill('1');
      await f.getByText('실행',{exact:true}).click();
      const dl=p.waitForEvent('download');
      await f.locator('a').click();
      const bytes=fs.readFileSync(await (await dl).path());
      await require('./verify-output.cjs')(id,files,bytes,ext);
      assert(await f.locator('body').evaluate(el=>el.scrollWidth<=innerWidth));
      await p.getByText('비우기',{exact:true}).click();
      console.log(id,'PASS');
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
