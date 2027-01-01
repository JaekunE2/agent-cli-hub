'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const wait=require('node:timers/promises').setTimeout;

// Short-lived output-only children of phase-fixture's isolated ptyhost.
const script=String.raw`
const fs=require('node:fs');
process.stdout.write('Ready '+process.argv[1]+'!');
process.stdin.setRawMode(true);
process.stdin.on('data',()=>fs.writeFileSync('unexpected-input',''));
setInterval(()=>{if(fs.existsSync('finish-cards'))process.exit(0)},200);
setTimeout(()=>process.exit(3),120000);
`;

module.exports=async({dir,server},test)=>{
  a.match(path.basename(dir),/^hub-phase-[\w-]+$/);
  const port=server.id.ptyPort;
  a(Number.isInteger(port)&&port>1024&&![7777,7779].includes(port));
  const headers={'x-token':fs.readFileSync(path.join(dir,'.token'),'utf8')};
  async function api(route,body){
    const res=await fetch('http://127.0.0.1:'+port+'/'+route,{headers,redirect:'error',
      ...(body&&{method:'POST',body:JSON.stringify(body)})});
    a.equal(res.status,200,route);
    return res.json();
  }
  const terms=async()=>(await api('info')).terms;
  a.equal((await terms()).length,0);
  const ids=Array.from({length:40},(_,i)=>String(i+1));
  try{
    for(const id of ids){
      await api('spawn',{id,cmd:process.execPath,args:['--max-old-space-size=24','-e',script,id],
        cwd:dir,env:{SystemRoot:process.env.SystemRoot},meta:{title:'Test session '+id,agent:'codex',cwd:dir}});
    }
    const rows=await terms();
    a.deepEqual(rows.map(t=>t.id).sort(),[...ids].sort());
    a(rows.every(t=>t.exited===null));
    await test(ids);
    a((await terms()).every(t=>t.exited===null));
  }finally{
    fs.writeFileSync(path.join(dir,'finish-cards'),'');
    for(let i=0;i<100&&(await terms()).some(t=>t.exited===null);i++)await wait(100);
  }
  const exited=await terms();
  a.equal(exited.length,40);
  a(exited.every(t=>t.exited===0));
  a(!fs.existsSync(path.join(dir,'unexpected-input')));
  console.log('PASS 40 native synthetic PTYs, no terminal input, 40 clean exits');
};
