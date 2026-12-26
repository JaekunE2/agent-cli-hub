'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('fallback scan shares concurrent reads and keeps transcript paths private', async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-fallback-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'projects','one');
  const bulk=path.join(root,'projects','p-work-slot1');
  fs.mkdirSync(dir,{recursive:true});
  fs.mkdirSync(bulk);
  const source=JSON.stringify({type:'user',message:{content:[{type:'text',text:'처음'}]}})+'\n';
  fs.writeFileSync(path.join(dir,'a.jsonl'),source+'{"type":"custom-title","customTitle":"제목"}');
  fs.writeFileSync(path.join(bulk,'skip.jsonl'),source);
  const seen=[];
  const recent=require('../recent-loader')(root,(id,p)=>seen.push([id,p]));
  const [first,second]=await Promise.all([recent(40),recent(10)]);
  assert.equal(first.length,1);
  assert.deepEqual(first,second);
  assert.notEqual(first[0],second[0]);
  assert.equal(first[0].title,'제목');
  assert.equal(first[0].firstPrompt,'처음');
  assert.equal(first[0].p,undefined);
  assert.deepEqual(seen,[['a',path.join(dir,'a.jsonl')]]);
  fs.writeFileSync(path.join(dir,'b.jsonl'),source);
  assert.equal((await recent(10)).length,2);
});
