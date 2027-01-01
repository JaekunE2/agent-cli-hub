'use strict';
const {once}=require('node:events');
const {fork}=require('node:child_process');
const assert=require('node:assert/strict');
module.exports=async function connect(){
  const worker=fork(require.resolve('./wiki-fixture.js'),[],{windowsHide:true});
  const exit=once(worker,'exit');
  const close=async()=>{
    if(worker.connected)worker.disconnect();
    const [code]=await exit;
    assert.equal(code,0,'Wiki server fixture failed');
  };
  try{
    const url=await Promise.race([once(worker,'message').then(([url])=>url),exit.then(()=>null)]);
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    return {url,close};
  }catch(err){await close();throw err}
};
