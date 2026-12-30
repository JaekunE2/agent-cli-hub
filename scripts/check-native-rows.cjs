'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const pack=require('./remote-rows-bridge.cjs')(mod.exports);
const legacy=require('../hub/remote-rows')();
let cases=0;
const compare=(...args)=>{
  const expected=legacy(...args);
  const actual=pack(...args);
  assert.deepEqual(actual,expected);
  cases++;
  return actual;
};
for(const fields of [['terms','consoles','live','activeApiChats'],['sessions'],['messages'],['projects'],
  ['questions'],['subagents'],['events'],['branches','commits'],['staged','unstaged','untracked']]){
  const scope=fields[0]+' 한글 🌐';
  const a={n:1,name:'가\n"나"',more:[true,null,99.8]},b={n:2};
  const build=rows=>Object.fromEntries(fields.map(k=>[k,rows]));
  const old=build([a,b,a]);
  compare(old,scope,fields,null);
  const prior=compare(old,scope,fields,'new').rowRevision;
  const reordered=compare(build([b,a,{n:3}]),scope,fields,prior);
  assert.deepEqual(reordered[fields[0]],[1,2,{n:3}]);
  compare(build([]),scope,fields,prior);
  compare(old,scope+'other',fields,prior);
  compare(build(Array(2001).fill(a)),scope,fields,prior);
  compare({},scope,fields,prior);
}
const first=compare({rows:[{}]},'first',['rows'],'new');
for(let i=0;i<50;i++)compare({rows:[{}]},'k'+i,['rows'],'new');
assert(!compare({rows:[{}]},'first',['rows'],first.rowRevision).rowBase);
const field=['sessions'],max={sessions:Array.from({length:2000},(_,i)=>({id:i}))};
const full=compare(max,'max',field,'new');
const diff=compare(max,'max',field,full.rowRevision);
assert.equal(diff.sessions.at(-1),1999);
assert(!require('./remote-rows-bridge.cjs')(mod.exports)(max,'max',field,full.rowRevision).rowBase);
console.log('PASS native remote rows parity',cases,'cases, independent caches and 2000-row boundary');
