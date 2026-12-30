'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]));
const core=m.exports;
if(!process.argv.includes('--rank-only'))require('./check-native-limits.cjs')(core);
const read=file=>fs.readFileSync(file,'utf8');
function converted(file,binding=core){
  const module={exports:{}},load=createRequire(path.resolve(file));
  const code=require('./native-bindings.cjs')(file,read(file));
  new Function('require','module',code)(name=>name==='../runtime/hub-native.node'?binding:load(name),module);
  return module.exports;
}
let calls=0;
const rank=converted('hub/memory-rank.js',{memoryRank(...args){calls++;return core.memoryRank(...args)}});
const original=require('../hub/memory-rank');
const notes=['배포는 앞으로 로컬만 사용해','그래프 색상 변경','CPU and tests','review'].map((request,i)=>({
  preview:'사용자 요청 · '+request+'\n작업 응답 · 완료했습니다.',session:String(i),group:'A'
}));
notes.push({preview:'사용자 요청 · 배포는 항상 원격만 사용해\n작업 응답 · 완료'},
  {preview:'사용자 요청 · 답변은 짧게\n작업 응답 · 네'},
  {session:'other',preview:'사용자 요청 · CPU 현황 문의\n작업 응답 · 검토 중'},
  ...Array.from({length:12},(_,i)=>({preview:'테스트 '+i})));
for(const q of ['배포를 진행','원격만','이전 작업','CPU','review','없는 키워드','continue','테스트'.normalize('NFD')]){
  for(const ids of [[],['1','A'],['other','B']]){
    calls=0;
    const hits=rank(q,notes,...ids);
    assert.equal(calls,1);
    assert.deepEqual(hits,original(q,notes,...ids));
    assert(hits.every(({n})=>notes.includes(n)));
  }
}
for(const cores of [1,2,16,64])for(const t of [0,10,999999,10000000,1200000000]){
  assert.equal(core.cpuPercent(1,t+1,1.8,cores),Math.round(Math.min(100,t/1e7/1.8/cores*100)*10)/10);
}
assert.equal(core.cpuPercent(2,1,1,4),null);
const hub={terms:new Map([[1,{id:1,pid:12,startedAt:10,exited:null}]]),agentOf:()=>'codex'};
async function run(api){
  let at=0;
  return api.measure({...hub,helperCall:async()=>({at:++at,samples:{12:[1,at*1e7]}})},async()=>{});
}
Promise.all([run(converted('hub/term-cpu.js')),run(require('../hub/term-cpu'))]).then(([a,b])=>{
  assert.deepEqual(a,b);
  console.log('Native CPU and memory score parity OK');
});
