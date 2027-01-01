'use strict';
const a=require('node:assert/strict'),run=require('./terminal-viewer-fixture');
(async()=>{
  for(const width of [390,1280])await run(width,async({page,wire,raw,read,until})=>{
    wire.holdInput=true;
    await raw.focus();
    await page.keyboard.type('git status ');
    await page.keyboard.insertText('한글');
    await page.keyboard.press('Enter');
    await until(()=>wire.input.includes('\r'));
    a.equal(read('keys'),'');
    a.equal(wire.input.at(-1),'\r');
    wire.release();
    await until(()=>read('keys').includes('\r'));
    a.equal(read('keys'),'git status 한글\r');
    a.equal(wire.input.join('').replace(/\x1b\[[IO]/g,''),'git status 한글\r');
    await until(()=>wire.lastSeq&&wire.acks.at(-1)?.seq===wire.lastSeq);
    a.ok(wire.acks.every((frame,i,all)=>frame.ok&&frame.seq>(all[i-1]?.seq||0)));
    // Network framing may break a run into several batches. Enter always gets its own.
    a.equal(wire.acks.at(-2).seq,wire.lastSeq-1);
    console.log('PASS ordered terminal input and final Rust ACK',width,wire.acks.length);
  });
})().catch(e=>{console.error(e);process.exitCode=1});
