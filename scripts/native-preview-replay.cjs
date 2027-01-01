'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({post,scope,active,cwd})=>{
  const value='공개 예시 입력';
  const replay=[{type:'fill',selector:'#user',text:value},{type:'click',selector:'#go'}];
  const {report,results}=await post('check',{...active,replay,value});
  a.deepEqual(results.map(x=>x.width),[1280,390]);
  a(report.passed,JSON.stringify(report.devices));a(report.replayable);
  for(const view of results){
    a.deepEqual(view.visualQa,{viewport:view.width+'x'+view.height,overflow:false,consoleErrors:0,pageErrors:0,status:'pass'});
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
  const file=cwd+'/index.html',source=fs.readFileSync(file,'utf8');
  try {
    fs.appendFileSync(file,'<div style="width:1600px;height:20px">wide</div><script>for(let i=0;i<2;i++)console.error("test");throw Error("test")</script>');
    const failed=await post('replay',{...scope,id:again.id});
    a.equal(failed.passed,false);
    for(const d of failed.devices){
      a.deepEqual(d.visualQa,{viewport:d.width+'x'+d.height,overflow:true,consoleErrors:2,pageErrors:1,status:'fail'});
    }
  } finally { fs.writeFileSync(file,source); }
  console.log('PASS desktop/mobile Korean form, screenshot, transient input, replay and removal');
};
