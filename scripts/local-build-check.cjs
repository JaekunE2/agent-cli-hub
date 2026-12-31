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
  swap(dir,changes,()=>check('new'));
  check('new');
  console.log('Rollback, concurrent edit, path and apply checks passed');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
