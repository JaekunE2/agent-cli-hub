'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const errors=[];
(async()=>{
  const rows=['a','b','c'].map((pinId,i)=>({kind:'recent',id:'demo',pinId,title:'same.txt',
    state:i===2?'missing':'pinned',result:i!==2,at:Date.now()-i}));
  const items=['a','b'].map(pinId=>({pinId,path:'D:/'+pinId+'/same.txt',name:'same.txt',kind:'text',size:6}));
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    if(u.pathname==='/api/artifact-file'){
      assert.equal(u.searchParams.get('session'),'demo');
      res.end(u.searchParams.get('path'));
      return true;
    }
    const data={'/api/work-summary':{local:true,rows,suggestions:[]},
      '/api/artifacts':{items,missing:[{pinId:'c',name:'same.txt'}]}}[u.pathname];
    if(data){res.setHeader('content-type','application/json');res.end(JSON.stringify(data));return true;}
  });
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    for(const width of [360,1280]){
      const p=await browser.newPage({viewport:{width,height:760}});
      p.setDefaultTimeout(5500);
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url);
      await p.keyboard.press('Control+Shift+i');
      await p.click('[data-ib-work]');
      await p.waitForSelector('[data-work]');
      await p.selectOption('[data-source]','error');
      await p.locator('[data-work]').filter({hasText:'파일 없음'}).waitFor();
      await p.selectOption('[data-source]','result');
      assert.equal(await p.locator('[data-work]').count(),2);
      await p.locator('[data-work]').nth(1).press('Enter');
      await p.locator('#avBody').filter({hasText:'D:/b/same.txt'}).waitFor();
      assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS summary preview by exact pin, missing filter',width);
      await p.close();
    }
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e,errors);process.exitCode=1;});
