'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  let f;
  try {
    f=await require('./wiki-fixture')();
    const p=await b.newPage({viewport:{width:360,height:780},hasTouch:true});
    p.setDefaultTimeout(6000);
    await p.goto(f.url+'/?open=t:1&tab=chat');
    await p.waitForSelector('[data-chat-tools]');
    const base='/api/session-groups/wiki?id=a';
    await p.evaluate(async url=>{
      for(const [title,body] of [['First','needle'],['Second','[[ First ]]'+'Z'.repeat(18000)]])
        await api(url,{method:'POST',body:{action:'save',parent:'home',title,body}});
    },base);
    const reads=[];
    p.on('request',req=>{
      const u=new URL(req.url());
      if(u.pathname.endsWith('/wiki'))reads.push(u.searchParams.get('view'));
    });
    const click=s=>p.locator('.wiki-layout '+s).first().click();
    await p.locator('[data-chat-tools]').first().click();
    const index=p.waitForResponse(r=>r.url().includes('view=index'));
    await p.getByRole('menuitem',{name:'그룹 위키'}).click();
    const response=await index;
    const {pages}=await response.json();
    assert.equal(pages.length,3);
    assert.deepEqual(pages.filter(p=>'body' in p).map(p=>p.body),['Start']);
    assert.ok((await response.body()).length<1000);
    assert.equal(await p.locator('.wiki-layout details').evaluate(el=>el.open),true);
    await p.locator('.wiki-layout input').first().fill('needle');
    const nav=p.locator('.wiki-layout nav');
    await nav.getByText('First').click();
    await p.locator('.wiki-layout details:not([open])').waitFor();
    await p.locator('.wiki-related').getByText('Second').click();
    await click('.wiki-link');
    await p.locator('article').filter({hasText:'needle'}).first().waitFor();
    assert.deepEqual(reads,['index','search','page','page']);
    console.log('PASS mobile index, search, links, cached return');
  }finally{try{await b.close()}finally{await f?.close()}}
})();
