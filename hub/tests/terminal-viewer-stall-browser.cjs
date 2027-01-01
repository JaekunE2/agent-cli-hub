'use strict';
const a=require('node:assert/strict');
require('./terminal-viewer-fixture')(390,async({page,wire,raw,draft,read,until})=>{
  wire.holdAck=true;
  const polls=[];
  page.on('request',r=>{
    if(r.method()==='GET'&&new URL(r.url()).pathname==='/api/term/stream')polls.push(true);
  });
  await raw.press('a');
  await draft.fill('keep');
  await draft.press('Enter');
  await raw.press('Enter');
  await page.getByText('이전 입력 접수 확인 중',{exact:true}).waitFor();
  await page.locator('#tsend:enabled').waitFor({timeout:13000});
  await until(()=>polls.length);
  await page.locator('#termConnectionStatus').waitFor({state:'hidden'});
  a.equal(await draft.inputValue(),'keep');
  a.equal(read('keys'),'a');
  a.equal(wire.acks[0].ok,true);
  await raw.press('x');
  await until(()=>read('keys').includes('x'));
  a.equal(read('keys'),'ax');
  console.log('PASS lost Rust WS acknowledgement preserves draft, HTTP takes new input only');
}).catch(e=>{console.error(e);process.exitCode=1});
