'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');

test('push clicks only open Hub session routes, reuse main Hub windows without reloading drafts',async()=>{
  const callbacks={},calls=[];
  const origin='https://hub.example';
  const windows=[{url:'https://other.example/'},{url:origin+'/preview'},{url:origin+'/',frameType:'nested'}];
  const self={
    location:{origin},addEventListener(type,fn){callbacks[type]=fn;},
    clients:{matchAll:()=>windows,openWindow:url=>calls.push(url)},
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/mobile-web/push-worker'),'utf8'),{self,URL});
  async function click(data) {
    let work;
    callbacks.notificationclick({notification:{data,close(){}},waitUntil:p=>work=p});
    await work;
    return calls.pop();
  }
  const id='aaaaaaaa-bbbb-cccc-dddd-123456789012';
  for(const target of ['term:7','structured:chat-'+id,'gemini:gemini-'+id,'recent:'+id]){
    assert.equal(await click({target}),'/#'+target+':chat');
  }
  for(const url of ['https://external.example','//external.example/',origin+'/api/overview']){
    assert.equal(await click({url,target:'term:8?x=secret'}),'/');
  }
  windows.push({url:origin+'/#term:5:chat',focus:()=>calls.push('focused'),
    postMessage:msg=>calls.push(msg.type+' '+msg.target),navigate:()=>calls.push('reload')});
  assert.equal(await click({target:'term:7'}),'hub-push-open term:7');
  assert.deepEqual(calls,['focused']);
  assert.equal(await click({url:'/#term:1:chat'}),'reload');
});
