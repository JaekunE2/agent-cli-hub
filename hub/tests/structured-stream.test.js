'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {updateSince}=require('../structured-chat-updates');

function fixture() {
  const view={
    agent:'local',messages:[{role:'user',text:'start'}],partial:'ab',status:'working',
    toolSeq:2,tools:[{name:'test',outcome:'failed',detail:'a'.repeat(4000)}],
    queue:[{id:'q',text:'요청'.repeat(10000)}],settingsRevision:1,workspaceDirs:['folder']
  };
  const query=new URLSearchParams({after:1,offset:1,status:'working',toolSeq:2,queue:'q',settingsRevision:1});
  return {view,query};
}
test('streaming can omit stable data without changing legacy replies',()=>{
  const {view,query}=fixture();
  const legacy=updateSince(view,query);
  for (const key of ['tools','queue','workspaceDirs'])assert.deepEqual(legacy[key],view[key]);
  query.set('compact','1');
  const out=updateSince(view,query);
  assert.equal(out.compact,1);
  assert.equal(out.partial,'b');
  for (const key of ['tools','queue','workspaceDirs'])assert.equal(key in out,false);
  assert.ok(Buffer.byteLength(JSON.stringify(out))<512);
  query.set('offset','2');
  assert.equal(updateSince(view,query).changed,false);
});
test('compact updates include replacements, explicit removals, and a new turn with the same tool counter',()=>{
  const {view,query}=fixture();
  query.set('compact','1');
  const changes={...view,queue:[{id:'q2',text:'next'}],toolSeq:3,tools:[{name:'B'}],settingsRevision:2,workspaceDirs:[]};
  const update=updateSince(changes,query);
  for(const key of ['tools','queue','workspaceDirs'])assert.deepEqual(update[key],changes[key]);
  const clear=updateSince({...view,queue:undefined,tools:undefined,toolSeq:0},query);
  assert.deepEqual(clear.tools,[]);
  assert.deepEqual(clear.queue,[]);
  const next=updateSince({...view,messages:[...view.messages,{},{}],tools:[{name:'next'}]},query);
  assert.deepEqual(next.tools,[{name:'next'}]);
});
