'use strict';
const {WebSocketServer}=require('ws');
const {Terminal}=require('@xterm/headless');
const {subscribe}=require('../terminal-preview');

module.exports=function previewServer() {
  const server=new WebSocketServer({noServer:true});
  const hub={terms:new Map()};
  const closed=[],opened=[],messages=[];
  function upgrade(req,socket,head) {
    const url=new URL(req.url,'http://localhost'),id=url.searchParams.get('id');
    if(url.pathname!=='/ws/term'||url.searchParams.get('preview')!=='1')return false;
    server.handleUpgrade(req,socket,head,ws=>{
      let term=hub.terms.get(id);
      if(!term) {
        const vt=new Terminal({cols:110,rows:30,allowProposedApi:true});
        term={id,startedAt:999+Number(id),exited:null,vt,clients:new Set()};
        hub.terms.set(id,term);
        vt.write('Ready '+id+'\r\n');
      }
      opened.push(id);
      ws.on('close',()=>closed.push(id));
      const send=ws.send.bind(ws);
      ws.send=body=>{messages.push({id,bytes:Buffer.byteLength(body),type:JSON.parse(body).type});send(body)};
      if(!subscribe(hub,term,ws,url))ws.send(JSON.stringify({type:'data',data:'desktop '+id}));
    });
    return true;
  }
  return {hub,upgrade,opened,closed,messages};
};
