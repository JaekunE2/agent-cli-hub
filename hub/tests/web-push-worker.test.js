'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');

test('session names head the notification and never enter the route or tag',async()=>{
  const callbacks={};
  let notice;
  const self={addEventListener(type,fn){callbacks[type]=fn;},
    registration:{showNotification(title,opts){notice={title,...opts};}}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/mobile-web/push-worker'),'utf8'),{self,URL});
  function show(payload){
    callbacks.push({data:{json:()=>payload},waitUntil(){}});
    return [notice.title,notice.body,notice.tag,notice.data.target];
  }
  const push={target:'term:7',agent:'codex',status:'done',text:'private'};
  assert.deepEqual(show(push),['Codex · #7','작업 완료','hub-term:7','term:7']);
  assert.deepEqual(show({...push,title:'주문 화면 개선'}),['주문 화면 개선','Codex · 작업 완료','hub-term:7','term:7']);
  assert.equal(show({...push,title:'secret',target:'https://external.example'})[0],'Codex');
  assert.equal(show({status:'test'})[0],'Agent CLI Hub');
});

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

test('relay notification clicks and icons stay with the subscribing Hub', async () => {
  const origin='https://relay.test', path='/h/alpha/';
  let routed, notice;
  const handlers={};
  const self={
    location:{origin}, addEventListener(type,fn){handlers[type]=fn;},
    registration:{scope:origin+path,showNotification(title,opts){notice=opts;}},
    clients:{matchAll:()=>[{url:origin+'/h/other/',focused:true},{url:origin+'/'}],
      openWindow:url=>{routed=url;}},
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/mobile-web/push-worker'),'utf8'),{self,URL});
  handlers.push({data:{json:()=>({target:'term:7',status:'done'})},waitUntil(){}});
  assert.equal(notice.icon,path+'icon-192.png');
  assert.notEqual(notice.tag,'hub-term:7');
  let work;
  for (const [data,expected] of [[notice.data,path+'#term:7:chat'],[{url:origin+'/h/other/'},path]]) {
    handlers.notificationclick({notification:{data,close(){}},waitUntil:p=>work=p});
    await work;
    assert.equal(routed,expected);
  }
});
