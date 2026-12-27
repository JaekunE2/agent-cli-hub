'use strict';
const fixture = require('./browser-fixture');
const {createHubEvents}=require('../hub-events');
const {createChatProgress}=require('../chat-progress');
const routes=require('../chat-progress-routes');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');

module.exports=async language=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-progress-web-'));
  const hub={baseDir:dir, config:{}};
  const events=createHubEvents();
  hub.publishEvent=events.publish;
  const progress=hub.chatProgress=createChatProgress(hub);
  const handle=routes(progress);
  const record={id:'smart-session',model:'gemini-test',account:'demo',cwd:dir,
    messages:Array.from({length:40},(_,i)=>({role:i%2?'assistant':'user',text:'긴 기록 · '+i}))};
  hub.terms=new Map([['2',{id:'2',meta:{sessionId:'codex-test'}}]]);
  hub.agentOf=()=> 'codex';
  hub.geminiChat={load:id=>id===record.id && record};
  const body=async req=>{let buf='';for await(const chunk of req)buf+=chunk;return JSON.parse(buf);};
  const send=(res,status,result)=>{
    res.writeHead(status,{'content-type':'application/json'});
    res.end(JSON.stringify(result));
  };
  const app=await fixture({list:()=>[],hidden:()=>new Set()},async (u,req,res)=>{
    if (u.pathname==='/api/events') { events.connect(req,res);return true; }
    if (u.pathname==='/api/gemini-chat') {
      send(res,200,u.searchParams.has('account')?{models:[]}:record);
      return true;
    }
    return handle(u.pathname,u,req,res,body,send);
  },{language});
  app.ws.on('connection',(socket,req)=>{
    if(req.url==='/ws/events') events.connectSocket(socket);
  });
  return {url:app.url,id:record.id,
    startTerm:()=>progress.start({term:hub.terms.get('2'),sessionId:'codex-test',agent:'codex',channel:'terminal'}),
    start:()=>progress.start({sessionId:record.id,agent:'gemini',channel:'gemini'}),
    close:async()=>{await app.close();fs.rmSync(dir,{recursive:true,force:true});}};
};
