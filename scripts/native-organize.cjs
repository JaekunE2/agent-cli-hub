'use strict';
const a=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
module.exports=async({host,get,key})=>{
  const path='converter-kit?op=organize';
  const meta=Buffer.from(JSON.stringify({tool:'csv-json',files:[{name:'가.csv',size:7}]}));
  const size=Buffer.alloc(4);size.writeUInt32LE(meta.length);
  const body=Buffer.concat([size,meta,Buffer.from('a,b\n1,2')]);
  const h={'x-hub-convert':'1'};
  const req=(buf,heads=h)=>host.api(path,{method:'POST',headers:{'x-token':key,...heads},body:buf});
  a.equal((await req(body,{})).status,403);
  for(const buf of [body.subarray(0,4),body.subarray(0,-1),Buffer.concat([body,Buffer.of(0)])])
    a.equal((await req(buf)).status,400);
  const local=await req(body);
  a.equal(local.headers.get('x-output-format'),'json');
  const remote=role=>get('/api/'+path,h,'POST',role,body.toString('base64'));
  a.equal((await remote('readonly')).status,403);
  const t=await remote('full');
  a.equal(t.status,200);
  a.deepEqual(JSON.parse(t.body),await local.json());
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const page=await browser.newPage({viewport:{width,height:740}});
      const hub='http://127.0.0.1:'+host.port;
      await page.route('**/*',r=>new URL(r.request().url()).origin===hub?
        r.continue({headers:{...r.request().headers(),'x-token':key}}):r.abort());
      await page.goto(hub+'/api/converter-kit?op=status');
      await page.setContent('<html lang="ko"><body style="margin:0"><div id="view" style="height:680px"></div></body></html>');
      await require('./native-organize-tab.cjs')(page);
      await page.close();
    }
  }finally{await browser.close()}
  console.log('PASS native organize, local/relay byte lengths, full role, desktop and mobile tabs');
};
