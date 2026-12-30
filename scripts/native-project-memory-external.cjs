'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({host,key,root})=>{
  let binding;
  const post=async(body,status=200)=>{
    const res=await host.api('shared-library',{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify({binding,...body})});
    a.equal(res.status,status,body.action);
    return res.json();
  };
  binding=(await post({action:'list'})).binding;
  const vault=path.join(root,'external');
  const write=(name,body)=>fs.writeFileSync(path.join(vault,name+'.md'),body);
  for(const name of ['concepts','entities','comparisons','queries','raw','.obsidian']){
    fs.mkdirSync(path.join(vault,name),{recursive:true});
  }
  fs.mkdirSync(path.join(root,'obsidian'),{recursive:true});
  fs.writeFileSync(path.join(root,'obsidian/obsidian.json'),JSON.stringify({
    vaults:{one:{path:vault},two:{path:vault},bad:{path:root}}}));
  a.deepEqual((await post({action:'vaults'})).vaults,[vault]);
  const bind={action:'inspect',parent:vault};
  await post(bind,400);
  write('SCHEMA','규칙');
  write('raw/private','outside');
  write('personal','outside');
  write('concepts/log-history','outside');
  write('entities/Moon','---\ntags: ["우주, 천체", 달] # 목록\naliases:\n  - 달\n---\n## 주기\n^[공전]');
  write('concepts/Tides','[[달#주기]] [[누락]] ' + String.fromCharCode(96)+'[[무시]]'+String.fromCharCode(96));
  write('queries/기록','[달](../entities/Moon.md)');
  write('index','[[concepts/Tides]] [[entities/Moon]] [[raw/gone#A]] [[raw/gone#B]]');
  await post(bind);
  const state=await post({action:'list'});
  binding=state.binding;
  a.equal(state.pages.length,3);
  a.deepEqual(state.missing,['raw/gone']);
  const page=id=>state.pages.find(p=>p.title===id);
  a.deepEqual(page('Moon').meta.tags,['우주, 천체','달']);
  a.equal(page('Moon').noSource,false);
  a.deepEqual(page('Tides').out,['entities/Moon.md']);
  a.deepEqual(page('Tides').broken,['누락']);
  a.equal(page('기록').unlisted,true);
  a.deepEqual(page('기록').out,['entities/Moon.md']);
  await post({action:'save',title:'읽기 전용',text:'x'},400);
  for(const invalid of ['tags: &ref [a]','title: a\ntitle: b','tags: [a','tags: *ref']){
    write('queries/검증','---\n'+invalid+'\n---\n문서');
    a.equal((await post({action:'list'})).available,false);
  }
  a.ok(!fs.existsSync(path.join(vault,'Hub Wiki')));
};
