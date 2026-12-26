'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage({viewport:{width:360,height:850}});
  p.setDefaultTimeout(5000);
  const errors=[],ops=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/git/**',r=>{
    if(r.request().method()==='POST')ops.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true,branch:'main',root:'demo',origin:null,commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}],
     local:['main','feature/demo'],remote:['other'],saves:[],head:'abc'}});
  });
  await p.goto(f.url);
  await p.waitForFunction(()=>booted&&state.terms.length);
  const open=async id=>{
    await p.evaluate(async id=>{
      await select({kind:'term',id},'chat',true);
      openCommandPalette('git');
    },id);
    await p.press('#cmdkIn','Enter');
    await p.waitForSelector('[data-gr-commit-msg]');
  };
  const input='[data-gr-commit-msg]';
  await open('2');
  await p.fill(input,'두 번째 세션 초안');
  await p.click('[data-session-git] summary');
  await p.waitForSelector('[data-git-op="switch"]');
  assert.equal(ops[0].term,'2');
  await p.click('[data-git-op="switch"]');
  await p.click('.hub-confirm [value=cancel]');
  assert.equal(ops.length,1);
  assert.equal(await p.locator('[data-gr-checks]').count(),0);
  await p.click('[data-drw-close]');
  await p.locator('[data-chat-tools]:visible').first().click();
  await p.getByRole('menuitem',{name:'더 보기',exact:true}).click();
  await p.locator('.more-menu button').filter({hasText:'체크리스트'}).click();
  await p.click('[data-template]');
  await p.fill('[data-session-checks] form input','확인 <test>');
  await p.press('[data-session-checks] form input','Enter');
  await p.check('[data-check="0"]');
  assert.equal(await p.locator('[data-check]').count(),5);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  for(const id of ['1','2']){
    await p.reload();
    await p.waitForFunction(()=>booted&&state.terms.length);
    await open(id);
    assert.equal(await p.inputValue(input),id==='1'?'':'두 번째 세션 초안');
    await p.click('[data-drw-close]');
    await p.locator('[data-chat-tools]:visible').first().click();
    await p.getByRole('menuitem',{name:'더 보기',exact:true}).click();
    assert.equal(await p.locator('.more-menu button').filter({hasText:'체크리스트'}).innerText(),id==='1'?'체크리스트':'체크리스트 1/5');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS same folder, isolated session checklist and Git drafts, branch cancel');
 }finally {await b.close();await f.close()}
})();
