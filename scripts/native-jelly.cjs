'use strict';
const a=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
module.exports=async({host,get,key},input)=>{
  const path='converter-kit?op=';
  const open=()=>host.api(path+'jelly').then(r=>r.json());
  const [{origin},again]=await Promise.all([open(),open()]);
  a.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  a.equal(again.origin,origin);
  const status=await get('/api/'+path+'status',{},'GET','full');
  a.equal(status.status,200);
  const relay=JSON.parse(status.body);
  a.equal((await get('/api/'+path+'status')).status,403);
  a.equal(relay.jelly,false);
  a.equal(relay.localOnly,true);
  a.equal((await get('/api/'+path+'jelly',{},'GET','full')).status,403);
  const hub='http://127.0.0.1:'+host.port;
  const home=await fetch(origin+'/hub-tools/');
  a.equal(home.status,200);
  a(home.headers.get('content-security-policy').includes('frame-ancestors '+hub+' http://localhost:'+host.port));
  a.equal((await fetch(origin+'/tools.json',{headers:{forwarded:'for=127.0.0.1'}})).status,403);
  for(const url of ['/%2e%2e%2fvercel.json','/hub-tools/%5c..%5cindex.html','/tools.json%3Afoo','/.token'])
    a.equal((await fetch(origin+url)).status,404);
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const page=await browser.newPage({viewport:{width,height:780},serviceWorkers:'block'});
      await page.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin===hub&&u.pathname==='/api/converter-kit')return r.continue({headers:{...r.request().headers(),'x-token':key}});
        return u.origin===origin?r.continue():r.abort();
      });
      await page.addInitScript(()=>document.addEventListener('change',e=>{
        if(e.target.files?.[0]?.name==='test.png')window.acceptedTestFile=true;
      },true));
      const top=await page.goto(hub+'/api/converter-kit?op=status');
      a.equal(top.status(),200);
      await page.setContent('<iframe style="width:100%;height:680px"></iframe>');
      const got=await page.evaluate(async({origin,bytes})=>{
        const frame=document.querySelector('iframe');
        frame.src=origin+'/hub-tools/';
        await new Promise(ok=>frame.onload=ok);
        const list=frame.contentDocument;
        if(list)return false;
        const ready=new Promise(ok=>addEventListener('message',e=>{
          if(e.origin!==origin||e.source!==frame.contentWindow||e.data!=='kit-ready')return;
          e.source.postMessage(new File([new Uint8Array(bytes)],'test.png',{type:'image/png'}),origin);
          ok(true);
        }));
        frame.src=origin+'/image/image-resizer/#hub';
        return Promise.race([ready,new Promise(ok=>setTimeout(()=>ok(false),12000))]);
      },{origin,bytes:[...input]});
      a(got,'Editor did not accept a local file');
      const target=page.frames().find(f=>f.url().includes('/image/image-resizer/'));
      await target.waitForFunction(()=>window.acceptedTestFile,null,{timeout:4000});
      await page.close();
    }
  }finally{await browser.close()}
  console.log('PASS local Jelly editor, isolated origin, mobile and desktop delivery');
};
