'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{once}=require('node:events');
const pause=require('node:timers/promises').setTimeout;

// A synthetic, paused reply lets both the deletion guard and live rendering exercise Rust.
module.exports=async test=>{
  const state={calls:[]},fake=require('../../scripts/native-structured-fake.cjs')(state);
  fake.listen(0,'127.0.0.1');
  await once(fake,'listening');
  try{
    await require('./phase-fixture.cjs')(dir=>{
      const url='http://127.0.0.1:'+fake.address().port+'/v1';
      fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
        {id:'fixture',label:'test',url,protocol:'openai',models:['gpt-oss']}
      ]));
    },async app=>{
      const {dir,post,server}=app;
      const create=await post('structured-chat',{action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',cwd:dir});
      a.equal(create.status,201);
      const {id}=await create.json();
      const submit=(text,revision)=>post('structured-chat',{id,action:'send',text,revision});
      async function wait(predicate){
        for(let i=0;i<150;i++){
          const chat=await (await server.api('structured-chat?id='+id)).json();
          if(predicate(chat))return chat;
          await pause(40);
        }
        a.fail('No expected state from synthetic local model');
      }
      const release=()=>{state.release?.();state.release=null};
      try{
        a.equal((await submit('hold',0)).status,202);
        await wait(chat=>chat.partial==='처음🚀');
        const finish=()=>{release();return wait(chat=>chat.status==='done')};
        await test({...app,id,finish,submit});
      }finally{release()}
    });
  }finally{fake.close()}
};
