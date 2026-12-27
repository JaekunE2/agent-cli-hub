'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugins/web-apps/server');
const relayApp = require('../relay-app');

test('스토어 설치 ID를 실행에 쓰고 대화 주소는 통합 경로로 유지한다', t => {
  const fs = require('node:fs'), path = require('node:path');
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'relay-store-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(baseDir,'data'));
  const app = {id:'gh-fixture',storeSource:{manifestId:'ai-relay'},type:'url',entryUrl:'http://127.0.0.1:4792/'};
  const apps = [{id:'dots-relay'},app];
  fs.writeFileSync(path.join(baseDir,'data','apps.json'),JSON.stringify({apps}));
  const hub = {baseDir,token:'fixture',appsMod:()=>({loadStore:()=>({apps})})};
  assert.equal(relayApp(hub).id,app.id);
  assert.equal(relayApp.isUnified({...app,entryUrl:'https://other.example/'}),false);
  const web = plugin({hub,config:{}});
  let dest;
  const res = {writeHead(code,h){dest=[code,h.location]},end(){}};
  web.handlePage('/app-gh-fixture/fixture/',{search:'?muse'},{headers:{}},res,assert.fail);
  assert.deepEqual(dest,[307,'/app-ai-relay/fixture/?muse']);
  web.handlePage('/app-muse-dots/fixture/',{search:''},{headers:{}},res,assert.fail);
  assert.deepEqual(dest,[307,'/app-ai-relay/fixture/muse/']);
});

test('relay app routes require Hub authorization and preserve the app path', () => {
  const hub = {token:'fixture'};
  const web = plugin({hub,config:{webApps:[{id:'ai-relay'}]}});
  const route = (method) => {
    let result;
    const res = {writeHead(code, headers){result=[code,headers.location]},end(){}};
    web.handlePage('/app-muse-dots/relay-session/',{search:''},
      {method,headers:{host:'localhost'}},res,(_,code)=>{result=[code]});
    return result;
  };
  assert.deepEqual(route('GET'),[401]);
  hub.authorizeRelayApp = req => req.method === 'GET';
  assert.deepEqual(route('POST'),[401]);
  assert.deepEqual(route('GET'),[307,'/app-ai-relay/relay-session/muse/']);
});

test('old Muse links preserve method, account and query only for the authenticated unified app', () => {
  function route(ids, token='fixture', origin='http://localhost', path='/restore') {
    const web = plugin({hub:{token:'fixture'},config:{webApps:ids.map(id=>({id}))}});
    let result;
    const res = {writeHead(code, headers){result=[code,headers.location]},end(){}};
    web.handlePage('/app-muse-dots/'+token+path,{search:'?theme=dark'},
      {method:'POST',headers:{host:'localhost',origin}},res,(_,code)=>{result=[code]});
    return result;
  }
  const apps=['ai-relay'];
  assert.deepEqual(route(apps),[307,'/app-ai-relay/fixture/muse/restore?theme=dark']);
  assert.deepEqual(route(apps,'fixture',undefined,''),[307,'/app-ai-relay/fixture/muse/?theme=dark']);
  assert.deepEqual(route(apps,'wrong'),[401]);
  assert.deepEqual(route(apps,'fixture','https://other.example'),[401]);
  assert.deepEqual(route([]),[404]);
});
