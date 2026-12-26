'use strict';
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function wikiFixture() {
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-wiki-ui-'));
  const hub={baseDir};
  Object.assign(hub,require('../term-manager').createTermManager(hub));
  const {handleSessionRoutes}=require('../routes-sessions').createSessionRoutes(hub);
  const term={id:'1',agent:'codex',title:'Testing',status:'idle',exited:null,startedAt:Date.now()};
  hub.saveSessionGroups({groups:[{id:'a',name:'Team',note:'Start',noteAt:1}],assignments:{'term:1':'a'}});
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async (u,req,res)=>{
    const send=(_,status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(data));
      return true;
    };
    if(u.pathname==='/api/overview')return send(res,200,{terms:[term],consoles:[],live:[],sessionGroups:hub.loadSessionGroups()});
    if(u.pathname==='/api/session-groups/wiki')return handleSessionRoutes(u.pathname,u,req,res,
      async()=>{let raw='';for await(const chunk of req)raw+=chunk;return JSON.parse(raw)},send,()=>true);
  });
  return {url:app.url,async close(){
    await app.close();
    fs.rmSync(baseDir,{recursive:true,force:true});
  }};
};
