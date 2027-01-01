'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const phase=require('./phase-fixture.cjs');
const cli=(model,account='')=>({agent:'codex',account,model,effort:'low'});
const local={agent:'local',serverId:'review',model:'demo',effort:'high'};

module.exports=async(test,provider=require('../../scripts/native-project-review-fake.cjs'))=>{
  a.equal(process.platform,'win32');
  if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
  const state={calls:[],efforts:['low','high']};
  const fake=provider(state);
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    await phase(dir=>{
      const cwd=path.join(dir,'work');
      fs.mkdirSync(cwd);
      const url='http://127.0.0.1:'+fake.address().port;
      fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
        {id:'review',label:'fixture',url,models:['demo']}]));
      return {cwd,models:require('./review-fallback-mock.cjs')(dir)};
    },async({dir,post,server,data:{cwd,models}})=>{
      const send=async(route,body,status=200,headers)=>{
        const reply=await post('projects'+route,body,headers);
        const result=await reply.json();
        a.equal(reply.status,status,route+' '+(result.error||reply.status));
        return result;
      };
      const create=async(model,fallbacks=[],title='review',{checks=['verify'],...fields}={})=>{
        const reviewSettings={source:'custom',target:cli(model),autoFallback:false,fallbacks};
        // A card without checks omits the field. A review reply must still provide [].
        const task={id:'check',title,detail:'test',stage:'review',checks:checks.length?checks:undefined,writePaths:[],after:[]};
        const {project:p}=await send('',{name:'review '+model,cwd,tasks:[task],termIds:[],reviewSettings,...fields});
        const board=async()=>{
          const data=await (await server.api('projects?board='+p.id)).json();
          return data.projects.find(row=>row.id===p.id);
        };
        const complete=(extra,status,headers)=>send('/autopilot/complete',
          {projectId:p.id,taskId:task.id,force:true,...extra},status,headers);
        return {p,complete,board};
      };
      await test({dir,models,send,create,cli,local,state});
      a.equal((await (await server.api('overview')).json()).terms.length,0);
    });
  }finally{fake.close();fake.closeAllConnections()}
};
