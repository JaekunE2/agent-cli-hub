'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  let dots=0,active=0,max=0,status=0,logs=0,appReads=0,lists=0;
  const app={id:'poll-test',name:'테스트',type:'report',status:'running',activeRunId:'a',actions:[]};
  const job={jobId:'one',status:'running',fileName:'demo.zip',startedAt:Date.now(),percent:5};
  await p.route('**/api/dots/status',r=>{dots++;return r.fulfill({json:{}})});
  await p.route(/\/api\/apps(?:[/?]|$)/,async route=>{
    const pathname=new URL(route.request().url()).pathname;
    const reply=json=>route.fulfill({json});
    if(pathname==='/api/apps'){lists++;return reply({apps:[app]})}
    if(!pathname.startsWith('/api/apps/poll-test'))return route.fallback();
    switch(pathname.split('/').pop()){
      case 'poll-test': appReads++;return reply({app});
      case 'runs': logs++;return reply({running:true,runs:[{runId:'a',status:'running',stdout:'log'}]});
      case 'export-info':return reply({fileName:'demo.zip'});
      case 'export':return reply({job});
      case 'export-status':{
        const n=++status;
        max=Math.max(max,++active);
        await new Promise(resolve=>setTimeout(resolve,440));
        active--;
        return reply({job:{...job,status:n>1?'ok':'running',percent:n>1?100:50}});
      }
      default:return route.fallback();
    }
  });
  await p.evaluate(()=>select({kind:'apps',id:'poll-test'}));
  const fold=p.locator('.app-run-log details');
  await fold.locator('summary').click();
  const refresh=p.waitForResponse(r=>r.url().includes('/poll-test/runs'));
  await p.click('#btnExportApp');
  await p.click('#btnExpStart');
  await p.locator('#expPctText').filter({hasText:'100%'}).waitFor();
  await p.click('#btnExpClose');
  await refresh;
  a.ok(logs>=2);
  a.equal(dots,0);
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  a.equal(await fold.getAttribute('open'),null);
  a.deepEqual({appReads,lists,status,max},{appReads:1,lists:0,status:2,max:1});
  console.log('PASS selected app only, log fold retained, no overlapping ZIP polling');
};
