'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {SearchIndex}=require('../searchindex');

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-watch-change-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  class Local extends SearchIndex {load(){} save(){}}
  const index=new Local(root,null,[]);
  const file=path.join(root,'fixture.jsonl');
  const row=text=>JSON.stringify({cwd:path.join(root,text),type:'user',timestamp:'2032-01-01T00:00:00Z',message:{content:text}})+'\n';
  fs.writeFileSync(file,row('first'));
  return {index,file,row,root};
}

test('same-size replacement drops the old folder even if message time is newer than file time',async t=>{
  const {index,file,row,root}=fixture(t);
  await index.updateFile(file);
  const prior=index.get('fixture');
  await index.updateFile(file);
  assert.equal(index.get('fixture'),prior);
  fs.writeFileSync(file,row('other'));
  fs.utimesSync(file,1700000000,1700000000);
  assert.equal(prior.offset,fs.statSync(file).size);
  await index.updateFile(file);
  const found=dir=>[...index.docs.candidates('claude',path.join(root,dir))].map(d=>d.firstPrompt);
  assert.deepEqual(found('first'),[]);
  assert.deepEqual(found('other'),['other']);
});

test('a watcher event after the outstanding read takes its snapshot still indexes the next line',async t=>{
  const {index,file,row}=fixture(t);
  const parsed=Promise.withResolvers(),release=Promise.withResolvers();
  const read=index.readFileUpdate.bind(index);
  index.readFileUpdate=async f=>{
    await read(f);
    parsed.resolve();
    await release.promise;
  };
  const prior=index.updateFile(file);
  await parsed.promise;
  const get=index.fileUpdates.get.bind(index.fileUpdates);
  index.fileUpdates.get=f=>{
    const pending=get(f);
    if(pending)release.resolve();
    return pending;
  };
  const event=Promise.withResolvers();
  const stop=index.watchFiles(id=>event.resolve(index.get(id).msgs.map(m=>m.text)))();
  const timer=setTimeout(()=>event.reject(Error('no change notification')),4500);
  try {
    fs.appendFileSync(file,row('second'));
    assert.deepEqual(await event.promise,['first','second']);
  } finally {
    clearTimeout(timer);
    stop();
    release.resolve();
    await prior;
  }
});
