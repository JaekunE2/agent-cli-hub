'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const wait=require('node:timers/promises').setTimeout;

module.exports=async({dir,server},test)=>{
  const key=fs.readFileSync(dir+'/.token','utf8');
  const port=server.id.ptyPort;
  const api=async(route,b)=>{
    const r=await fetch('http://127.0.0.1:'+port+'/'+route,{headers:{'x-token':key},
      ...(b&&{method:'POST',body:JSON.stringify(b)})});
    a.equal(r.status,200);
    return r.json();
  };
  const script="const fs=require('fs');setInterval(()=>{if(fs.existsSync(process.argv[1]))process.exit(0)},50);setTimeout(()=>process.exit(1),40000)";
  const done=[];
  async function spawn(meta){
    const id=String(750+done.length),flag=dir+'/done-'+id;
    done.push(flag);
    const {startedAt}=await api('spawn',{id,cmd:process.execPath,args:['-e',script,flag],cwd:dir,
      env:{SystemRoot:process.env.SystemRoot},meta:{cwd:dir,kind:meta.agent,...meta}});
    const term=async()=>(await api('info')).terms.find(t=>t.id===id);
    a.equal((await term()).exited,null);
    async function exit(){
      fs.writeFileSync(flag,'');
      for(let i=0;i<100;i++){
        if((await term())?.exited===0)return;
        await wait(50);
      }
      a.fail('Disposable PTY did not exit');
    }
    return {id,startedAt,exit};
  }
  try{await test(spawn)}finally{for(const file of done)fs.writeFileSync(file,'')}
};
