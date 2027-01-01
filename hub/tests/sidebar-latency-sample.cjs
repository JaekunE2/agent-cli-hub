'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
require('./phase-fixture.cjs')(dir=>{
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const source=fs.readFileSync(cli,'utf8'),assignments={},files=[];
  const groups=Array.from({length:22},(_,i)=>({id:'grp-'+i,name:'목록 '+i}));
  for(let i=1;i<=119;i++){
    const file=cli.replace(id(1),id(i));
    fs.writeFileSync(file,source.replace('작업 요청','목록 측정 '+i));
    assignments['sid:'+id(i)]=groups[i%22].id;
    files.push(file);
  }
  fs.writeFileSync(dir+'/session-groups.json',JSON.stringify({version:1,groups,assignments}));
  return files;
},async({server,data})=>{
  for(const route of ['recent?n=119&branches=1','session-groups','overview']){
    const times=[];
    for(let n=0;n<25;n++){
      const start=performance.now(),res=await server.api(route);
      const body=await res.json();
      times.push(performance.now()-start);
      a.equal(res.status,200);
      if(route.startsWith('recent')){
        a.ok(body.sessions.length===119);
        a.ok(Number.isFinite(body.timing.totalMs));
        if(!n)console.log('visible',body.sessions.length,'seeded',data.length);
      }
      if(route==='session-groups')a.equal(body.sessionGroups.groups.length,22);
    }
    const first=times.shift(),p95=times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1];
    console.log(route,'initial',first.toFixed(1),'warm p95',p95.toFixed(1),'ms',times.length,'samples');
    a.ok(p95<100,route+' warm p95');
  }
  for(const file of data)fs.appendFileSync(file,'\n');
  const res=await server.api('recent?n=119&branches=1&fresh=1');
  a.equal(res.status,200);
  const body=await res.json();
  a.ok(body.sessions.length>=100);
  console.log('PASS rescan',body.sessions.length,body.timing.totalMs,'ms');
}).catch(e=>{console.error(e);process.exitCode=1});
