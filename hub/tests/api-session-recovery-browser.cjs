'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  await p.goto(app.url);
  await p.evaluate(()=>{
   const original=window.fetch;
   window.reads=[];window.cancelled=0;
   window.fetch=(path,o={})=>{
    const id=new URL(path,location.href).searchParams.get('id');
    if(!id||!/^\/api\/(structured|gemini)-chat/.test(path))return original(path,o);
    reads.push(id);
    if(id.endsWith('slow'))return new Promise((resolve,reject)=>{
      o.signal?.addEventListener('abort',()=>{cancelled++;reject(o.signal.reason)},{once:true});
    });
    if(reads.filter(x=>x===id).length===1)return Promise.resolve(Response.json({error:'relay unavailable'},{status:503}));
    return Promise.resolve(Response.json({id,status:'done',agent:'codex',account:'demo',model:'demo',
     cwd:'D:\\demo',revision:1,messages:[{role:'assistant',text:'success '+id}]}));
   };
  });
  for(const kind of ['structured','gemini']){
   const id=kind+'-id';
   await p.evaluate(kind=>{void select({kind,id:kind+'-slow'})},kind);
   await p.waitForFunction(kind=>reads.includes(kind+'-slow'),kind);
   await p.evaluate(({id,kind})=>select({kind,id}),{id,kind});
   assert.ok(await p.evaluate(()=>cancelled>0));
   const retry=p.locator('#view [data-retry-session]');
   await retry.waitFor();
   if(kind==='gemini')await retry.click();
   else await p.evaluate(()=>window.dispatchEvent(new Event('hub-reconnected')));
   await p.getByText('success '+id,{exact:true}).waitFor();
   assert.equal(await p.evaluate(id=>reads.filter(x=>x===id).length,id),2);
  }
  assert.equal(await p.evaluate(()=>cancelled),2);
  assert.deepEqual(errors,[]);
  console.log('PASS cancelled obsolete reads and recovered saved sessions');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
