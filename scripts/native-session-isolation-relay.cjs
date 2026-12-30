'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
module.exports=async dir=>{
  const hub=await require('./native-relay-mock.cjs')();
  fs.mkdirSync(dir+'/.agent-cli-hub',{recursive:true});
  fs.writeFileSync(dir+'/.agent-cli-hub/chbook-relay.json',JSON.stringify({enabled:true,relayUrl:hub.base+'/one',
    secret:randomUUID(),hubId:'chb-existing'}));
  let seq=0;
  const request=async(role,body,status,path='/api/term/new',method='POST',headers={})=>{
    for(let n=0;n<120&&!hub.socket;n++)await delay(40);
    a.ok(hub.socket,'local relay not connected');
    const reqId=++seq;
    let result;
    function listen(raw){
      const message=JSON.parse(raw);
      if(message.type==='http_res'&&message.reqId===reqId)result=message;
    }
    const socket=hub.socket;
    socket.on('message',listen);
    socket.send(JSON.stringify({type:'http_req',role,method,path,reqId,
      headers,body:Buffer.from(JSON.stringify(body)).toString('base64')}));
    for(let n=0;n<180&&!result;n++)await delay(40);
    socket.off('message',listen);
    a.equal(result?.status,status,'relay '+role+' '+path);
    const data=JSON.parse(Buffer.from(result.body,'base64'));
    a.ok(!JSON.stringify(data).includes('native-isolate-'));
    return data;
  };
  request.socket=()=>hub.socket;
  return {request,close:hub.close};
};
