const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const kit=require('../convert-kit');
const root=path.join(process.env.LOCALAPPDATA,'AgentCliHub/Converters/47c7a5e3-24202e24');
const [mode,log,...only]=process.argv.slice(2);
const jelly=mode==='jelly';
(async()=>{
  const items=jelly?require('../convert-kit/catalog').jelly(root):(await require('../convert-kit/filee').formats(root,'')).formats;
  const queue=items.filter(i=>!only.length||only.includes(i.id));
  if(!queue.length||only.length&&queue.length!==only.length)throw Error('Check tool IDs');
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname!=='/api/converter-kit')return false;
    await kit(req,res,url,(r,status,data)=>r.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data)));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  const check=require('./sweep-'+mode+'.cjs');
  fs.writeFileSync(log,'',{flag:'wx'});
  let count=0,failed=0;
  async function worker(){
    const p=await browser.newPage({viewport:{width:390,height:820},serviceWorkers:'block'});
    p.setDefaultTimeout(10000);
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>viewApps());
    await p.locator('.app-tile-main').filter({hasText:'F_Converter'}).click();
    if(jelly)await p.locator('[data-task=jelly]').click();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message.slice(0,110)));
    while(queue.length){
      const t=queue.shift();
      errors.length=0;
      let result;
      try{result=await check(p,t,items)}
      catch(e){result={error:e.message.slice(0,160)}}
      fs.appendFileSync(log,JSON.stringify({id:t.id,...result,errors})+'\n');
      if(errors.length||result.wide||(jelly?
        result.actual!==t.id||!result.visible||result.failure||!result.controls:
        result.error&&result.error!=='ambiguous'||result.enabled!==!!result.targets&&!result.error||
          result.note?.includes('찾을 수 없습니다')))failed++;
      if(++count%100===0)console.log(mode,count);
    }
  }
  try{await Promise.all(Array.from({length:jelly?4:2},worker))}
  finally{await browser.close();await app.close()}
  console.log({mode,count,failed});
  if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
