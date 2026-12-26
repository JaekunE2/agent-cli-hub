'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {SearchIndex}=require('../searchindex');
const {TranscriptDocuments}=require('../transcript-documents');

test('recent order is shared across providers without caching visibility or leaking edits',()=>{
  const index=new class extends SearchIndex {load(){} save(){}}(__dirname,null,[]);
  const docs=index.docs;
  const hidden=new Set(),owners=new Map();
  function put(i){
    const id=String(i);
    docs.set(id,{id,agent:[undefined,'codex','agy'][i%3],mtime:i%19,lastUserAt:i%5,
      title:'session '+i,auto:i%7===0,msgs:i%13?[{}]:[]});
  }
  for(let i=0;i<400;i++)put(i);
  for(let n=0;n<100;n++){
    const d=docs.get(String(n));
    d.mtime+=n;
    if(n%3===0)d.lastUserAt=n;
    docs.touch(d);
    if(n%2)hidden.add(String(n*3));
    if(n%4)owners.set(String(n*7%400),{});
    if(n%5===0)put(100+n);
    if(n%7===0)docs.delete(String(399-n));
    const snapshot=docs.recentOrder;
    for(const agent of ['','agy','codex','claude']){
      const auto=n%4===1;
      const limit=n%37;
      const expected=[...docs.values()].filter(r=>r.msgs.length && !hidden.has(r.id)
        && (!agent || (r.agent||'claude')===agent) && (auto || !r.auto || owners.has(r.id)))
        .sort((a,b)=>(b.lastUserAt || b.mtime)-(a.lastUserAt || a.mtime))
        .slice(0,limit).map(r=>r.id);
      const result=index.recent(limit,auto,agent,hidden,owners);
      assert.deepEqual(result.map(x=>x.sessionId),expected);
      if(result.length) {
        result[0].title='local edit';
        assert.notEqual(docs.get(expected[0]).title,result[0].title);
      }
      assert.equal(snapshot,docs.recentOrder);
    }
  }
  const earlier=docs.recentOrder, d=docs.get('99');
  d.mtime++;
  docs.touch(d,false);
  assert.equal(docs.recentOrder,earlier);
  assert.equal(index.recent(1)[0].mtime,d.mtime);
  const other=new TranscriptDocuments(docs);
  docs.clear();
  assert.equal(docs.recentOrder.length,0);
  assert.ok(other.recentOrder.length);
});
