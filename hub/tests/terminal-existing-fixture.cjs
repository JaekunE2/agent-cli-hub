'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const stub=String.raw`
const fs=require('node:fs');
const [agent,...args]=process.argv.slice(2);
const sid=args.find(v=>v.length===36);
fs.appendFileSync('starts',JSON.stringify({agent,pid:process.pid,sid})+'\n');
process.stdin.setRawMode(true);
process.stdin.on('data',()=>fs.appendFileSync('bytes','1'));
process.stdout.write(agent==='codex'?'\r\n› \r\n? for shortcuts':'\r\n❯ ');
setInterval(()=>{
  if(fs.existsSync('done'))process.exit(0);
  if(fs.existsSync('end-'+process.pid)){
    process.stdout.write('\r\nTo continue this session, run:\r\ncodex resume '+sid+'\r\n');
    setTimeout(()=>process.exit(0),45);
  }
},90);
setTimeout(()=>process.exit(3),60000);
`;
module.exports=test=>require('./phase-fixture.cjs')(dir=>{
  if(process.env.HUB_NATIVE_DEV==='0'&&process.env.HUB_STAGED_CHECK){
    const assets=require('../../scripts/native-check-assets.cjs')();
    a.equal(assets.bin,require('node:path').join(process.env.HUB_STAGED_CHECK,'runtime'));
  }else a.equal(process.env.HUB_NATIVE_DEV,'1');
  a.equal(process.env.CCD_NATIVE_RELAY,'0');
  fs.writeFileSync(dir+'/stub.cjs',stub);
  for(const ag of ['codex','claude']) fs.writeFileSync(dir+'/'+ag+'.cmd',
    '@echo off\r\n"'+process.execPath+'" "%~dp0stub.cjs" '+ag+' %*\r\n');
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const data=fs.readFileSync(cli,'utf8').replace('"private-folder"',JSON.stringify(dir)+',"id":"'+id(1)+'"');
  fs.writeFileSync(cli,data);
  return {sid:id(1),cli,data};
},async({post,open,server,dir,data:{sid,cli,data}})=>{
  const read=()=>fs.existsSync(dir+'/starts')?
    fs.readFileSync(dir+'/starts','utf8').split('\n').slice(0,-1).map(JSON.parse):[];
  const all=async()=>(await(await server.api('overview')).json()).terms;
  const until=async f=>{for(let n=0;n<120;n++){if(await f())return;await delay(50)}throw Error('Timeout '+f)};
  try{
    const finish=pid=>fs.writeFileSync(dir+'/end-'+pid,'');
    await test({post,open,dir,sid,read,all,until,finish});
    a.equal(fs.readFileSync(cli,'utf8'),data);
  }finally{fs.writeFileSync(dir+'/done','')}
});
