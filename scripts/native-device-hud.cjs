'use strict';
const a=require('node:assert/strict');
module.exports=async({send,relay,token})=>{
  const hud=(target,action,id,status=200)=>send({target,action,id},status,'hud-control');
  const pc=await hud('pc','list');
  a.ok(!pc.controls.some(x=>x.action==='home'));
  a.match((await hud('pc','status')).message,/GB/);
  a.deepEqual((await hud('phone','list')).devices.map(x=>x.id),['usb']);
  await hud('phone','home','watch',400);
  await hud('phone','home','usb');
  const opts={'content-type':'application/json'};
  await relay('readonly',{target:'phone',action:'home',id:'usb'},403,'/api/hud-control','POST',opts);
  await relay('readonly',{},403,'/api/test-device','GET');
  const body={target:'pc',action:'list'};
  const remote=await relay('full',body,200,'/api/hud-control','POST',opts);
  a.deepEqual(remote,pc);
  await relay('full',{action:'input',token,key:'back'},409,'/api/test-device','POST',opts);
  await relay('full',{action:'open',id:'locked'},409,'/api/test-device','POST',opts);
};
