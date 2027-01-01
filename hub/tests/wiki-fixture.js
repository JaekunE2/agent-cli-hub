'use strict';
const fs=require('node:fs'),path=require('node:path');
const start=require('../../scripts/native-server-fixture.cjs');

async function wikiFixture(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-wiki-ui-'));
  const key=require('node:crypto').randomUUID();
  const term={id:'1',agent:'codex',title:'Testing',status:'idle',exited:null,startedAt:Date.now()};
  let server,app;
  async function close(){
    try{if(app)await app.close()}
    finally{if(server)await server.stop(true)}
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
  try{
    fs.mkdirSync(path.join(dir,'data'));
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'session-groups.json'),JSON.stringify({
      version:1,groups:[{id:'a',name:'Team',color:'blue',note:'Start',noteAt:1}],
      assignments:{'term:1':'a'},groupOrders:{}
    }));
    const old=process.env.PATH;
    try{
      process.env.PATH=dir;
      process.env.CCD_NATIVE_RELAY='0';
      server=await start(dir,key,null,null,'side');
    }finally{process.env.PATH=old}
    app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
      if(u.pathname==='/api/overview'){
        const {sessionGroups}=await (await server.api('overview')).json();
        res.setHeader('content-type','application/json');
        res.end(JSON.stringify({terms:[term],consoles:[],live:[],sessionGroups}));
        return true;
      }
      if(u.pathname!=='/api/session-groups/wiki')return false;
      const headers={'x-token':key,'content-type':'application/json'};
      const opts={method:req.method,headers};
      if(req.method==='POST'){
        req.setEncoding('utf8');
        let body='';
        for await(const chunk of req)body+=chunk;
        opts.body=body;
      }
      const r=await server.api('session-groups/wiki'+u.search,opts);
      res.writeHead(r.status,{'content-type':'application/json'});
      res.end(Buffer.from(await r.arrayBuffer()));
      return true;
    });
    return {url:app.url,close};
  }catch(e){await close();throw e}
}

// Keep the owner of the disposable Rust server alive through browser teardown.
if(require.main===module){
  if(!process.send)throw Error('Run a wiki browser test')
  const disconnected=require('node:events').once(process,'disconnect');
  wikiFixture().then(async app=>{
    try{
      if(process.connected)process.send(app.url);
      await disconnected;
    }finally{await app.close()}
  }).catch(e=>{console.error('Wiki fixture failed',e.code||e.name);process.exitCode=1;if(process.connected)process.disconnect()})
}else module.exports=require('./wiki-fixture-client.cjs');
