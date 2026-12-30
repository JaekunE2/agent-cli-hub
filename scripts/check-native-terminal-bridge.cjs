'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const core=mod.exports,subscribe=require('./terminal-stream-bridge.cjs')(core);
for(const name of ['terminal-answer','terminal-preview','remote-rows']){
  const file=path.resolve('hub/tests/'+name+'.test.js');
  const req=createRequire(file);
  const load=id=>{
    if(id==='../terminal-answer'||id==='../terminal-preview')return {subscribe:(...args)=>subscribe(...args,id==='../terminal-answer'),fragment:core.answerFragment};
    if(id==='../remote-rows')return ()=>require('./remote-rows-bridge.cjs')(core);
    return req(id);
  };
  require('node:vm').compileFunction(fs.readFileSync(file,'utf8'),['require'],{filename:file})(load);
}
const stream=new core.TerminalStream();
const answer=(s,at=1)=>JSON.parse(stream.answer(['• '+s],'codex',at,true)||'null');
assert.equal(answer('한😀').text,'한😀');
assert.equal(answer('한😀'),null);
assert.deepEqual(answer('한😀글'),{type:'answer',at:1,offset:3,delta:'글'});
assert.equal(answer('한😀글!',2).text,'한😀글!');
assert.equal(answer('Updated planning').text,'Updated planning');
assert.equal(answer('Updated Plan').text,'');
const prefix='😀'.repeat(21);
stream.preview([prefix+'😃후'],null);
const patch=JSON.parse(stream.preview([prefix+'😄후'],null));
assert.equal(patch.from,42);
assert.equal(patch.to,44);
assert.equal(patch.text,'😄');
assert.equal(core.answerFragment(['● private'],'unknown'),'');
assert.equal(core.answerFragment(['• old',...Array(80).fill('  more')],'codex'),'');
const server=require('./native-bindings.cjs')('hub/server.js',fs.readFileSync('hub/server.js','utf8'));
assert(!/require\(['"]\.\/terminal-(answer|preview)/.test(server));
const start=server.indexOf('const answerOnly=url.searchParams');
const end=server.indexOf('const relay = isRelayReq(req);',start);
assert(start>0&&end>start);
const route=require('node:vm').compileFunction(server.slice(start,end)+'return "viewer";',['require','hub','t','ws','url']);
const t={id:'1',startedAt:10,pid:22,exited:null};
const hub={terms:new Map([['1',t]]),agentOf:()=>'codex'};
const closed=[],ws={once(){},close:code=>closed.push(code)};
const open=query=>route(name=>{assert.equal(name,'../runtime/hub-native.node');return core},
  hub,t,ws,new URL('http://localhost/?'+query));
assert.equal(open('answer=1&start=11'),undefined);
assert.equal(open('preview=1&text=1&pid=23'),undefined);
assert.deepEqual(closed,[4009,4009]);
assert.equal(open('preview=1&start=10'),'viewer');
assert.equal(open('start=10'),'viewer');
console.log('PASS UTF-16 offsets, answer boundaries, preview patches and packaged route binding');
