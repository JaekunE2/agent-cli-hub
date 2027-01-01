'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {setTimeout:wait}=require('node:timers/promises');
const run=require('./phase-fixture.cjs');

const script=String.raw`
const fs=require('node:fs');
fs.appendFileSync('launches','1');
process.stdin.setRawMode(true);
process.stdin.on('data',chunk=>fs.appendFileSync('keys',chunk));
let n=0;
setInterval(()=>{
  const frames=fs.readFileSync('frames','utf8').split('\n');
  while(n<frames.length-1){
    const item=JSON.parse(frames[n++]);
    if(item===null)process.exit(0);
    process.stdout.write(item);
  }
},40);
setTimeout(()=>process.exit(3),110000);
`;
module.exports=(agent,test)=>run(dir=>{
  fs.writeFileSync(dir+'/frames','');
  fs.writeFileSync(dir+'/keys','');
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  return {sessionId:agent==='codex'?id(1):null,cli};
},async({dir,server,data:{sessionId,cli},open})=>{
  const key=fs.readFileSync(dir+'/.token','utf8');
  async function pty(route,b){
    const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+route,{headers:{'x-token':key},
      ...(b&&{method:'POST',body:JSON.stringify(b)})});
    a.equal(r.status,200);return r.json();
  }
  const read=name=>fs.readFileSync(dir+'/'+name,'utf8');
  const write=s=>fs.appendFileSync(dir+'/frames',JSON.stringify(s)+'\n');
  const term=await pty('/spawn',{id:'100000001',cmd:process.execPath,args:['-e',script],cwd:dir,
    env:{SystemRoot:process.env.SystemRoot},meta:{title:'Test '+agent,agent,kind:agent,cwd:dir,sessionId}});
  const overview=async()=>(await (await server.api('overview')).json()).terms.find(t=>t.id===term.id);
  const show=(page,tab)=>page.evaluate(([id,tab])=>select({kind:'term',id},tab,true),[term.id,tab]);
  async function until(predicate){
    for(let i=0;i<120;i++){if(await predicate())return;await wait(50)}
    throw Error('timeout '+predicate.toString().slice(0,160));
  }
  try{
    await until(()=>fs.existsSync(dir+'/launches'));
    const info=async()=>(await pty('/info')).terms[0];
    const output=async()=>(await pty('/buf?id='+term.id)).buf;
    const meta=patch=>pty('/meta',{id:term.id,meta:patch});
    const page=(width,setup)=>open(width,setup,width===390);
    await test({term,server,open:page,cli,read,write,overview,show,until,info,output,meta,dir});
    a.equal(read('launches'),'1');
    a.equal((await pty('/info')).terms[0].pid,term.pid);
  }finally{write(null)}
});
