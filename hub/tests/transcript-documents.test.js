'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {SearchIndex}=require('../searchindex');
const {createTermManager}=require('../term-manager');
class Local extends SearchIndex { load(){} }

test('late directory, append, timestamp-only update and truncation change only the matching resume history',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-candidates-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const index=new Local(root,root,[]);
  const hub=createTermManager({index,baseDir:root,CA:{MAIN:root}});
  const start=Date.UTC(2026,2,20);
  const term={id:'1',cwd:root,meta:{cmd:'codex.exe',spawnedAt:start,args:['resume','--last'],envFlags:{CODEX_HOME:root}}};
  const find=()=>hub.termDocOf(term)?.id;
  const id=n=>'aaaaaaaa-bbbb-4ccc-8ddd-00000000000'+n;
  const file=n=>path.join(root,'rollout-'+id(n)+'.jsonl');
  const update=async(n,ms)=>{
    const at=new Date(start+ms);
    fs.utimesSync(file(n),at,at);
    await index.updateFile(file(n));
  };
  for(const n of [1,2]){
    fs.writeFileSync(file(n),'');
    await update(n,-5000);
    const meta={type:'session_meta',payload:{cwd:root,id:id(n),timestamp:new Date(start-9000).toISOString()}};
    fs.appendFileSync(file(n),JSON.stringify(meta)+'\n');
    await update(n,-n*1000);
  }
  assert.equal(find(),id(1));
  fs.appendFileSync(file(2),'{}\n');
  await update(2,1000);
  assert.equal(find(),id(2));
  await update(1,2000);
  assert.equal(find(),undefined);
  fs.truncateSync(file(1));
  await update(1,3000);
  assert.equal(find(),id(2));
});

test('a late folder assignment cannot resurrect a replaced record',()=>{
  const {recordFolder,TranscriptDocuments}=require('../transcript-documents');
  const a={id:'left',agent:'claude'},b={...a};
  const docs=new TranscriptDocuments([[a.id,a]]);
  docs.set(b.id,b);
  recordFolder(docs,a,__dirname);
  const active=()=>[...docs.candidates('claude',__dirname)];
  assert.deepEqual(active(),[]);
  recordFolder(docs,b,__dirname+'/.');
  assert.deepEqual(active(),[b]);
  docs.delete(b.id);
  assert.deepEqual(active(),[]);
});
