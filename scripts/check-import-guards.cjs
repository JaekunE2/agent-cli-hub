'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {transfer}=require('./native-import-fixture.cjs');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'import-guards-'));
const src=path.join(root,'source'),dst=path.join(root,'target'),other=path.join(root,'extra');
try{
  for(const dir of [src,dst,other])fs.mkdirSync(dir);
  const fav=path.join(src,'favorites.json');
  fs.writeFileSync(fav,JSON.stringify(['term:123','sid:existing-123']));
  assert.throws(()=>transfer(src,src));
  for(const f of ['terms-state.json','terms-state.sqlite3','terms-state.sqlite3.initialized','config.json']){
    const file=path.join(dst,f);
    fs.writeFileSync(file,'unchanged');
    assert.throws(()=>transfer(src,dst),{code:'USED'});
    assert.deepEqual(fs.readdirSync(dst),[f]);
    assert.equal(fs.readFileSync(file,'utf8'),'unchanged');
    fs.unlinkSync(file);
  }
  for(const dir of [src,dst]){
    const data=path.join(dir,'data');
    fs.symlinkSync(other,data,process.platform==='win32'?'junction':'dir');
    try{assert.throws(()=>transfer(src,dst))}finally{fs.unlinkSync(data)}
    assert.deepEqual(fs.readdirSync(other),[]);
    assert.deepEqual(fs.readdirSync(dst),[]);
  }
  fs.writeFileSync(path.join(src,'session-groups.json'),JSON.stringify({
    groups:[{id:'g',name:'프로젝트',color:'#ffff00'}],
    assignments:{'sid:existing-123':'g','sid:orphan':'missing','term:123':'g'},
    groupOrders:{g:['sid:existing-123','term:123'],missing:['sid:orphan']}
  }));
  transfer(src,dst);
  const read=name=>JSON.parse(fs.readFileSync(path.join(dst,name),'utf8'));
  assert.deepEqual(read('favorites.json'),['sid:existing-123']);
  const groups=read('session-groups.json');
  assert.deepEqual(groups.assignments,{'sid:existing-123':'g'});
  assert.deepEqual(groups.groupOrders,{g:['sid:existing-123']});
  assert.equal(groups.groups[0].color,'#ffff00');
  assert.deepEqual(fs.readdirSync(dst).sort(),['config.json','favorites.json','session-groups.json']);
  console.log('PASS import guards, active target, linked folders and stable session IDs');
}finally{fs.rmSync(root,{recursive:true,force:true})}
