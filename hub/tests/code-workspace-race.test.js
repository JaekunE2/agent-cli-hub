'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {readWorkspaceFile,writeWorkspaceFile}=require('../code-workspace');
const {createCodeOperations}=require('../code-workspace-operations');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'editor-save-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=fs.realpathSync(dir),name='main.txt',file=path.join(root,name);
  const ops=createCodeOperations(path.join(root,'data'));
  return {ops,write:text=>fs.writeFileSync(file,text),save:opts=>writeWorkspaceFile(root,name,'mine',opts),
    read:()=>readWorkspaceFile(root,name),remove:()=>fs.unlinkSync(file),
    backup:()=>ops.backup(root,name,file),history:()=>ops.history(root,name).ids,
    restore:(id,expectedHash)=>ops.mutate(root,{action:'restore',path:name,id,expectedHash})};
}
test('an edit during backup defeats even a previously confirmed or mtime-only save',async t=>{
  const f=fixture(t);
  for (const force of [true,false]) {
    f.write('base');
    await assert.rejects(f.save({force,expectedMtimeMs:f.read().mtimeMs,beforeWrite:()=>f.write('peer')}),{conflict:true});
    assert.equal(f.read().content,'peer');
  }
});
test('conflict confirmation covers only the version the user saw',async t=>{
  const f=fixture(t);
  f.write('one');
  const expectedHash=f.read().hash;
  f.write('two');
  await assert.rejects(f.save({expectedHash}),{conflict:true,currentHash:f.read().hash});
  f.remove();
  await assert.rejects(f.save({expectedHash}),{conflict:true,missing:true});
  f.write('new file');
  await assert.rejects(f.save({expectedMissing:true}),{conflict:true});
  assert.equal(f.read().content,'new file');
});
test('history restore cannot overwrite a more recent edit',t=>{
  const f=fixture(t);
  f.write('old');f.backup();
  const {hash}=f.read();
  f.write('peer');
  assert.throws(()=>f.restore(f.history()[0],hash),{conflict:true});
  assert.equal(f.read().content,'peer');
  assert.equal(f.history().length,1);
});
test('the oldest visible snapshot can be restored at the retention limit',t=>{
  const f=fixture(t);
  for(let n=0;n<30;n++){f.write(String(n));f.backup()}
  const oldest=f.history().at(-1);
  const text=f.ops.history(f.read().root,'main.txt',oldest).content;
  f.write('current');
  f.restore(oldest,f.read().hash);
  assert.equal(f.read().content,text);
  assert.equal(f.history().length,30);
});
test('edits during staging survive',async t=>{
  const f=fixture(t),write=fs.writeFileSync;
  f.write('a');
  t.mock.method(fs,'writeFileSync',(name,...args)=>{
    write(name,...args);
    if (name.endsWith('.tmp'))f.write('peer');
  });
  await assert.rejects(f.save({expectedHash:f.read().hash}),{conflict:true});
  assert.equal(f.read().content,'peer');
  assert.deepEqual(fs.readdirSync(f.read().root),['main.txt']);
});
