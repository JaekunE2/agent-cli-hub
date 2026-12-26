'use strict';
const {WebSocketServer}=require('ws');
const {json}=require('node:stream/consumers');
const {writeInteractiveTerm}=require('../interactive-term-input');
const attach=require('../terminal-viewer');

module.exports=async function viewerFixture(mode){
 const server=new WebSocketServer({noServer:true}),wire=[];
 const sessionId='aaaaaaaa-bbbb-cccc-dddd-000000000002';
 const t={id:'2',startedAt:1000,exited:null,clients:new Set(),buf:'ready\r\n',cols:80,rows:24,meta:{sessionId}};
 const slow=Promise.withResolvers(),dock=Promise.withResolvers();
 const hub={baseDir:__dirname,config:{},terms:new Map([['2',t]]),touchUserInput(){},resizeTerm:()=>false,
  writeInteractiveTerm:(...args)=>writeInteractiveTerm(hub,...args)};
 const {handleSessionRoutes}=require('../routes-sessions').createSessionRoutes(hub);
 const q=require('../pty-write-queue')(hub,hub.terms,async(_,body)=>{
  if(body.data==='a'){
   await slow.promise;
   if(mode==='reject')return {ok:false};
  }
  wire.push(body.data);
  return {ok:true};
 });
 t.proc={write:(...args)=>q.write(t,...args)};
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname==='/api/overview'){
   const term={id:'2',startedAt:1000,exited:null,sessionId,agent:'codex'};
   res.end(JSON.stringify({terms:[term,{...term,id:'1',sessionId:sessionId+'1'}],features:{streamReceipts:true}}));
   return true;
  }
  if(u.pathname==='/api/term/send'){
   wire.push((await json(req)).text);
   await dock.promise;
   res.end(JSON.stringify({ok:mode!=='failed',queued:mode==='queued'}));
   return true;
  }
  if(u.pathname==='/api/term/stream')
   return handleSessionRoutes(u.pathname,u,req,res,()=>json(req),
    (_,status,payload)=>res.writeHead(status).end(JSON.stringify(payload)),()=>true);
 },{handleUpgrade(req,sock,head){
  const url=new URL(req.url,'http://localhost');
  if(url.pathname!=='/ws/term'||!url.searchParams.has('start'))return false;
  server.handleUpgrade(req,sock,head,ws=>{
   attach(hub,t,ws,url,{relay:true,inputError:()=>ws.send('{"type":"input-error","error":"rejected"}')});
  });
  return true;
 }});
 return {t,hub,app,wire,slow,dock,async close(){
  slow.resolve();dock.resolve();server.close();await app.close();
 }};
};
