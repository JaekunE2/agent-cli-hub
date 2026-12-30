'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async function(req,work,port){
  const fixture={seq:2,tickets:[
    {id:'g1-fixture',status:'granted',gpu:'local:3',memMB:1000,transfer:{dest:'fixture-only'}},
    {id:'g2-fixture',status:'waiting',gpu:'any',exclusive:true,position:2,lanes:['local:3']}
  ]};
  const path=work+'/gpu-queue-'+port+'.json';
  fs.writeFileSync(path,JSON.stringify(fixture));
  await req('gpu/ticket?id=unknown',null,404);
  const first=await req('gpu/ticket?id=g1-fixture');
  a.equal(first.gpu,'local:3');a.equal(first.transfer,undefined);
  const second=await req('gpu/ticket?id=g2-fixture');
  a.equal(second.position,2);a.deepEqual(second.lanes,['local:3']);
  for(const op of ['request','heartbeat','est','release','toggle','priority','fetch','execute','follow','storage']){
    await req('gpu/'+op,{id:'g1-fixture'},503);
    await req('gpu/'+op,{id:'g1-fixture'},403,{'x-hub-relay-role':'full'});
  }
  a.deepEqual(JSON.parse(fs.readFileSync(path,'utf8')),fixture);
};
