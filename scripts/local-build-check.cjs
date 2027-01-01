'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const {hash,safe}=require('./local-package.cjs');
const swap=require('./local-swap.cjs');
const dir=fs.mkdtempSync(p.resolve('dist','test-local-update-'));
try{
  const files=['launcher.exe','index.html','integrity.json'];
  const changes=files.map(name=>{
    const file=p.join(dir,name),source=file+'.next';
    fs.writeFileSync(file,'old');
    fs.writeFileSync(source,'new');
    return {name,source,old:hash(file),next:hash(source)};
  });
  const check=expected=>files.forEach(name=>assert.equal(fs.readFileSync(safe(dir,name),'utf8'),expected));
  for(const name of ['../foo','C:/x','./index.html','a\\b','/x'])assert.throws(()=>safe(dir,name));
  assert.throws(()=>swap(dir,changes,()=>{check('new');throw Error('bad signature')}),/bad signature/);
  check('old');
  assert.throws(()=>swap(dir,[changes[0],{...changes[1],old:'changed'}],()=>{}),/Concurrent/);
  check('old');
  fs.mkdirSync(p.join(dir,'hub/public'),{recursive:true});
  const name='hub/public/mini.js',dest=p.join(dir,name);
  const added={...changes[0],name,old:null};
  for(const file of ['wiki-blocks.css','wiki-events.js']){
    const wiki={...added,name:'hub/public/'+file};
    assert.throws(()=>swap(dir,[wiki],()=>{throw Error('rollback')}),/rollback/);
    assert.equal(fs.existsSync(p.join(dir,wiki.name)),false);
  }
  assert.throws(()=>swap(dir,[added,...changes],()=>{throw Error('rollback')}),/rollback/);
  assert.equal(fs.existsSync(dest),false);
  swap(dir,[added,...changes],()=>check('new'));
  assert.equal(fs.readFileSync(dest,'utf8'),'new');
  assert.throws(()=>swap(dir,[added],()=>{}),/EEXIST/);
  check('new');
  console.log('Rollback, concurrent edit, path and apply checks passed');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
