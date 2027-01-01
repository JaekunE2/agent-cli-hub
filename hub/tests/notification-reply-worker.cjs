'use strict';
const a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
module.exports=async function click(){
  const listeners={}, origin='https://phone.invalid';
  let event,message,opened,connected=true;
  const client={url:origin+'/',focus:async()=>{},postMessage:m=>{message=m}};
  const self={
    registration:{scope:origin+'/',showNotification:async(_,data)=>{event=data}},
    location:{origin},addEventListener:(name,fn)=>{listeners[name]=fn},
    clients:{matchAll:async()=>connected?[client]:[],openWindow:async url=>{opened=url;return client}},
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/mobile-web/push-worker.js'),'utf8'),{self,URL});
  async function emit(name,data){
    let task;
    listeners[name]({...data,waitUntil:p=>{task=p}});
    await task;
  }
  const valid={target:'term:7',agent:'claude',status:'done',replyId:'a'.repeat(64),replyUntil:Date.now()+300000};
  for(const change of [{replyUntil:0},{status:'waiting'},{target:'recent:x'},{replyId:'bad'}]){
    await emit('push',{data:{json:()=>({...valid,...change})}});
    a.equal(event.actions,undefined);
  }
  await emit('push',{data:{json:()=>valid}});
  a.equal(event.actions[0].action,'reply');
  const notification={...event,close(){}};
  await emit('notificationclick',{notification});
  a.equal(message.replyId,undefined);
  await emit('notificationclick',{notification,action:'reply'});
  a.ok(message.replyId===valid.replyId);
  connected=false;message=null;
  await emit('notificationclick',{notification,action:'reply'});
  a.equal(opened,'/#term:7:chat');
  a.ok(message.replyId===valid.replyId);
  return JSON.parse(JSON.stringify(message));
};
