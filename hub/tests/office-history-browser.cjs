'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage();
    await page.route('**/*',r=>{
      const name=new URL(r.request().url()).pathname;
      if(name==='/')return r.fulfill({contentType:'text/html',body:'<main></main>'});
      if(!['/office-history.js','/office-versions.js'].includes(name))return r.abort();
      return r.fulfill({path:path.join(__dirname,'../public',name),contentType:'text/javascript'});
    });
    await page.goto('http://127.0.0.1/');
    await page.evaluate(async()=>{
      const {historyFor}=await import('/office-history.js');
      const h=await historyFor('test',new Uint8Array([1]));
      await h.save(new Blob(['수정']),'임시본');
    });
    await page.reload();
    const result=await page.evaluate(async()=>{
      const {historyFor}=await import('/office-history.js');
      const h=await historyFor('test',new Uint8Array([1]));
      const other=await historyFor('test',new Uint8Array([2]));
      const file=new Blob([new Uint8Array([1])]);
      let conflict=false,closed=false,aborted=false;
      let count=0;
      try{
        await h.replace({
          getFile:async()=>count++?new Blob(['changed']):file,
          createWritable:async()=>({
            write:async()=>{},close:async()=>{closed=true},abort:async()=>{aborted=true}
          })
        },new Blob(['editing']));
      }catch(e){conflict=e.message==='conflict'}
      const backup=(await h.list())[0];
      for(let i=0;i<10;i++)await h.save(new Blob([String(i)]),'편집본');
      const rows=await h.list();
      await h.clear();
      return [await h.draft.blob.text(),!!other.draft,conflict,closed,aborted,
        backup.type,backup.blob.size,rows.length,await rows[0].blob.text(),(await h.list()).length];
    });
    assert.deepEqual(result,['수정',false,true,false,true,'원본 백업',1,6,'9',0]);
    console.log('office draft recovery, conflict, backup and retention passed');
  }finally{await browser.close()}
})();
