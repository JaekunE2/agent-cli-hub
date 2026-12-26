'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createTermManager}=require('../term-manager');
const {TranscriptDocuments}=require('../transcript-documents');

const start=Date.UTC(2026,11,12,0,0,59,750);
const cwd=__dirname;
const doc=(at,tail='000000000000')=>{
  const h=at.toString(16).padStart(12,'0');
  return {id:h.slice(0,8)+'-'+h.slice(8)+'-7000-8000-'+tail,cwd,agent:'codex',mtime:at};
};
function setup(args=[]){
  const docs=new TranscriptDocuments();
  const hub=createTermManager({baseDir:cwd,CA:{MAIN:cwd},index:{docs,get:id=>docs.get(id)}});
  const t={id:'1',cwd,meta:{cmd:'codex.exe',args,spawnedAt:start}};
  hub.terms.set(t.id,t);
  return {docs,hub,t,find:()=>hub.termDocOf(t)?.id,add:d=>docs.set(d.id,d)};
}

test('a fresh Codex launch skips older folders and times, keeps minute boundaries and ambiguous matches',()=>{
  const {docs,find,add}=setup();
  let reads=0;
  for(let n=1;n<=5000;n++)add({...doc(start-100000*n),get auto(){reads++;return false},mtime:start});
  add({...doc(start+5),cwd:cwd+'-elsewhere'});
  add(doc(start+60000));
  const a=doc(start+300),b=doc(start+300,'000000000001');
  add(a);
  assert.equal(find(),a.id);
  assert.equal(reads,0);
  add(b);
  assert.equal(find(),undefined);
  docs.delete(a.id);
  assert.equal(find(),b.id);
  add({...b,cwd:cwd+'/moved'});
  assert.equal(find(),undefined);
  add({...b,id:'old',createdAt:new Date(start+600).toISOString()});
  assert.equal(find(),'old');
  docs.clear();
  assert.equal(find(),undefined);
});

test('resume --last reuses history but checks live ownership, replacement and deletion',()=>{
  const {docs,find,add,hub}=setup(['resume','--last']);
  const a=doc(start-6000), b=doc(start-3000);
  let reads=0;
  add({...a,mtime:start+100,get auto(){reads++;return false}});
  add({...b,mtime:start+300});
  const busy={id:'2',cwd,meta:{cmd:'codex.exe',sessionId:a.id}};
  hub.terms.set(busy.id,busy);
  assert.equal(find(),b.id);
  busy.meta.sessionId=b.id;
  assert.equal(find(),a.id);
  add({...doc(start-200),cwd:cwd+'/unrelated'});
  assert.equal(find(),a.id);
  assert.equal(reads,1);
  hub.terms.delete(busy.id);
  assert.equal(find(),undefined);
  add({...a,auto:true});
  assert.equal(find(),b.id);
  docs.delete(b.id);
  assert.equal(find(),undefined);
});
