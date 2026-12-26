'use strict';
const assert=require('node:assert/strict');
(async()=>{
  const {ctx,start,release,incoming,checks,errors,close}=await require('./chat-held-fixture')();
  try{
    await ctx.addInitScript(()=>{
      const hub=new URL(location.href).searchParams.get('relay')||'first';
      window.HUB_RELAY_BASE='/h/'+hub;
    });
    const p=await start();
    release();
    const held=()=>p.locator('[data-chat-send-note]').getByText(/held test/).waitFor();
    await held();
    const url=new URL(p.url());
    url.searchParams.set('relay','second');
    await p.goto(url.href);
    await p.locator('[data-chat-prompt]:visible').first().waitFor();
    assert.equal(await p.evaluate(()=>hubRelayPrefix),'/h/second');
    assert.equal(await p.evaluate(()=>chatSendRecovery.size),0);
    assert.equal(await p.evaluate(()=>chatOutboxes.size),0);
    assert.equal(await p.locator('[data-chat-prompt]:visible').first().inputValue(),'');
    url.searchParams.set('relay','first');
    await p.goto(url.href);
    await held();
    assert.equal(await p.evaluate(()=>hubRelayPrefix),'/h/first');
    assert.equal(await p.evaluate(()=>chatSendRecovery.size),1);
    assert.equal(await p.locator('[data-chat-prompt]:visible').first().inputValue(),'A');
    assert.deepEqual(incoming.map(x=>x.text),['A']);
    assert.equal(checks.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS relay prefix separates retained errors and drafts for identical IDs');
  }finally{await close()}
})().catch(e=>{console.error(e);process.exitCode=1});
