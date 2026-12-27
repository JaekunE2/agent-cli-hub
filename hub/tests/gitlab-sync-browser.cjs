'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const base='https://gitlab.com/demo/app', errors=[];
  let book={revision:0,items:[]};
  async function open(width) {
    const p=await b.newPage({viewport:{width,height:840}});
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(8000);
    await p.route('**/api/sessions/*/checks?*',r=>{
      if (r.request().method()==='PUT') {
        const {revision,items}=r.request().postDataJSON();
        if (revision!==book.revision) return r.fulfill({status:409,json:{error:'conflict'}});
        book={revision:revision+1,items};
      }
      return r.fulfill({json:book});
    });
    await p.route('**/api/git/**',r=>{
      const {action}=r.request().postDataJSON()||{};
      const json=action==='jobs'?{items:[{id:7,text:'CI 실패 · demo',url:base+'/-/jobs/7',done:false}]}:
        action==='trace'?{trace:'mock failure'}:
        action==='issues'?{items:[{text:'#35 이슈',url:base+'/-/issues/35',done:false}]}:
        {ok:true,branch:'main',root:'demo',origin:{lab:true,base},commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}],
         local:['main','fix'],remote:[],saves:[],head:'abc',count:1};
      return r.fulfill({json});
    });
    await p.goto(f.url);
    await p.waitForFunction(()=>booted&&state.terms.length);
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
    await p.evaluate(()=>openCommandPalette('git'));
    await p.press('#cmdkIn','Enter');
    await p.click('[data-session-git] summary');
    return p;
  }
  const a=await open(1280);
  await a.fill('[data-lab] input','#35');
  await a.press('[data-lab] input','Enter');
  await a.click('[data-link]');
  await a.waitForSelector('[data-check]');
  const p=await open(360);
  await p.click('[data-jobs]');
  await p.click('[data-log]');
  await p.getByText('mock failure').waitFor();
  await p.click('[data-link]');
  await p.waitForSelector('[data-check="1"]');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
  assert.equal(book.items.length,2);
  assert(!JSON.stringify(book).includes('mock failure'));
  await p.check('[data-check="1"]');
  await a.waitForSelector('[data-check="1"]:checked',{timeout:15000});
  assert.deepEqual(errors,[]);
  console.log('PASS GitLab issue, CI failure and device sync');
 } finally {await b.close();await f.close();}
})();
