'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const writes=[];
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname!=='/api/term/send')return;
  writes.push(await require('node:stream/consumers').json(req));res.end('{"ok":true}');return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&state.terms.length===2);
  const [first,second]=await p.evaluate(()=>{
    const terms=state.terms.slice(0,2).map(t=>({...t}));
    Object.assign(terms[0],{startedAt:500,sessionId:'s1'});
    return terms;
  });
  const selectOnly=async term=>{
    await p.evaluate(terms=>{state.terms=terms;return openCompareDrawer()},[term,second]);
    await p.uncheck('[data-cmp-term="'+second.id+'"]');
    await p.fill('[data-cmp-prompt]','same title');
  };
  await selectOnly(first);
  await p.evaluate(()=>{state.terms[0].sessionId='s2'});
  await p.click('[data-cmp-send]');
  await p.getByText('세션 변경됨',{exact:true}).waitFor();
  assert.equal(await p.inputValue('[data-cmp-prompt]'),'same title');
  assert.equal(writes.length,0);
  assert.ok(await p.isDisabled('[data-cmp-open="'+first.id+'"]'));
  await p.keyboard.press('Escape');
  await p.locator('[data-cmp-root]').waitFor({state:'detached'});
  await selectOnly({...first,sessionId:'s2'});
  await p.click('[data-cmp-send]');
  await p.locator('[data-cmp-status]').filter({hasText:'전달 완료'}).waitFor();
  assert.equal(writes.length,1);
  assert.equal(writes[0].expectedSessionId,'s2');
  assert.equal(writes[0].expectedStartedAt,500);
  console.log('PASS comparison drawer reselect after conversation changed');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
