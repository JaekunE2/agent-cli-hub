'use strict';
const assert=require('node:assert/strict'),WS=require('../hub/node_modules/ws');
const {setTimeout:wait}=require('node:timers/promises');
module.exports=async function check(cwd,server,key,{keep=false}={}){
  const url='ws://127.0.0.1:'+server.port+'/ws/schedules';
  const frames=[];
  const ws=new WS(url,{headers:{'x-token':key}});
  ws.on('message',msg=>frames.push(JSON.parse(msg.toString())));
  let failure;
  ws.on('error',e=>{failure=e});
  async function next(){
    for(let i=0;i<150&&!frames.length&&!failure;i++)await wait(20);
    if(failure)throw failure;
    assert(frames.length,'Missing schedule event');
    return frames.shift();
  }
  try{
    assert.deepEqual(await next(),{type:'schedules.ready',seq:0});
    const response=await server.api('schedules',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({name:'event',target:{cwd},trigger:{kind:'interval',everyMinutes:10},prompt:'private'})});
    assert.equal(response.status,201);
    const {item}=await response.json();
    assert.deepEqual(await next(),{type:'schedules.changed',seq:1,scheduleIds:[item.id],runIds:[]});
    const list=await (await server.api('schedules')).json();
    assert.equal(list.seq,1);
    assert.equal(list.items[0].id,item.id);
    console.log('Native schedule WebSocket initial sequence and post-commit change passed');
  }finally{
    ws.close();
    const fs=require('node:fs'),path=require('node:path');
    if(!keep)fs.rmSync(path.join(cwd,'data/schedules.json'),{force:true});
    if(!keep&&fs.existsSync(path.join(cwd,'data')))fs.rmdirSync(path.join(cwd,'data'));
  }
};
