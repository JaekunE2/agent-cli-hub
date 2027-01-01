'use strict';
const assert=require('node:assert/strict');
module.exports=async({server,post,requests,once})=>{
  const channel='webapps/signal-hud/view/channel';
  const brief='webapps/hud-studio/view/hub-brief';
  const file='webapps/hud-studio/view/signal-hud-android.apk';
  const h={'x-signal':'1','x-studio':'1'};
  const home={op:'home',client:'c'.repeat(32)};
  const before=requests.length,empty=Buffer.alloc(0);
  assert.equal((await fetch('http://127.0.0.1:'+server.port+'/api/'+file)).status,401);
  assert.equal((await post(channel,home,{...h,'x-hub-relay-role':'full'})).status,403);
  assert.equal((await post(brief,empty,{...h,'cf-connecting-ip':'127.0.0.1'})).status,403);
  assert.equal((await server.api(brief)).status,405);
  assert.equal((await post(file,empty,h)).status,405);
  for(const [path,body,headers] of [
    [channel,home,{}],[channel+'?path=other',home,h],[channel,{...home,op:'run'},h],
    [channel,{...home,text:'surplus'},h],[channel,{...home,op:'phone',text:'x'.repeat(201),rev:'one'},h],
    [channel,{...home,client:'x'.repeat(3000)},h],[brief,{},h],[brief,empty,{'x-studio':'1'}]
  ])assert.equal((await post(path,body,headers)).status,400,path);
  const page=await server.api('webapps/plain/view/channel');
  assert.equal(page.status,200);
  assert.match(await page.text(),/<iframe[^>]+credentialless/);
  assert.equal((await post('webapps/plain/view/channel',home,h)).status,405);
  assert.equal(requests.length,before);
  once(res=>res.writeHead(302,{location:'/forbidden'}).end());
  assert.equal((await post(brief,empty,h)).status,502);
  once(res=>res.writeHead(200,{'content-type':'application/vnd.android.package-archive'}).end('<html>'));
  assert.equal((await server.api(file)).status,502);
  once(res=>res.writeHead(200,{'content-type':'application/json'}).end(' '.repeat(65537)));
  assert.equal((await post(brief,empty,h)).status,502);
  assert.deepEqual(requests.slice(before),['/hub-brief','/signal-hud-android.apk','/hub-brief']);
  for(const extra of [{steps:[]},{client:home.client,notice:'',steps:[]}]){
    const room={state:'work',rev:'one',target:'local-fixture',...extra};
    once(res=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(room)));
    const response=await post(channel,home,h);
    assert.equal(response.status,200,'busy room');
    assert.deepEqual(await response.json(),{state:'work',rev:'one',target:true});
  }
  console.log('PASS local HUD scope, method, payload, iframe, busy room and response controls');
};
