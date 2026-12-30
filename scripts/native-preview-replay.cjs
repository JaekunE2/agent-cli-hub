'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({post,scope,active,cwd})=>{
  const value='공개 예시 입력';
  const replay=[{type:'fill',selector:'#user',text:value},{type:'click',selector:'#go'}];
  const {report,results}=await post('check',{...active,replay,value});
  a.deepEqual(results.map(x=>x.width),[1280,390]);
  a(report.passed,JSON.stringify(report.devices));a(report.replayable);
  for(const view of results){
    a.equal(view.network.length,1);
    a.equal(view.network[0].status,200);
    a.deepEqual(Object.keys(view.network[0]).sort(),['method','ms','status','step']);
  }
  const dir=cwd+'/data/preview-history/';
  for(const row of fs.readdirSync(dir))a(!fs.readFileSync(dir+row,'utf8').includes(value));
  a.equal((await post('history',scope)).reports[0].id,report.id);
  const again=await post('replay',{...scope,id:report.id});
  a(again.passed&&again.replayOf===report.id);
  const saved=await post('report',{...scope,id:again.id});
  a(saved.results.every(x=>x.image.length>100));
  await post('remove-report',{...scope,id:report.id});
  await post('report',{...scope,id:report.id},404);
  a.equal((await post('history',scope)).total,1);
  await require('./native-preview-observe.cjs')({post,scope,id:again.id});
  console.log('PASS desktop/mobile Korean form, screenshot, transient input, replay and removal');
};
