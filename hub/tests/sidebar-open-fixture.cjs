'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=test=>require('./phase-fixture.cjs')(dir=>{
  const {cli,id}=require('../../scripts/native-history-data.cjs')(dir,true);
  const source=fs.readFileSync(cli,'utf8');
  const titles=['작업','오래된 부모 세션의 아주 긴 한글 분기 이름 '.repeat(9),'자식 분기 '.repeat(20)];
  const branches=[];
  const terms=titles.map((title,i)=>{
    const sid=id(i+1),parent=id(i);
    fs.writeFileSync(cli.replace(id(1),sid),source.replace('작업 요청',title));
    if(i)branches.push({childSessionId:sid,parentSessionId:parent,atIndex:i});
    return {customTitle:title,sessionId:sid,agent:'codex',cwd:dir,status:'idle',
      branch:{isBranch:!!i,parentSessionId:i?parent:null,childCount:i<2?1:0,parentTitle:titles[i-1]}};
  });
  fs.writeFileSync(dir+'/.branches.json',JSON.stringify({branches}));
  return terms;
},async({dir,data,server,open})=>{
  const key=fs.readFileSync(dir+'/.token','utf8');
  const code="const fs=require('fs');process.stdin.on('data',()=>fs.writeFileSync('input','1'));setInterval(()=>{if(fs.existsSync('done'))process.exit(0)},80);setTimeout(()=>process.exit(2),100000)";
  try{
    for(const [i,meta] of data.entries()){
      const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+'/spawn',{method:'POST',headers:{'x-token':key},
        body:JSON.stringify({id:String(700+i),cmd:process.execPath,args:['-e',code],cwd:dir,meta,env:{SystemRoot:process.env.SystemRoot}})});
      a.equal(r.status,200);
    }
    for(const width of [1280,390]){
      const p=await open(width,null,width===390);
      if(width===390)await p.click('#btnMenu');
      await p.locator('#side .srow[data-key="term:702"]').first().waitFor();
      await test(p,width);
    }
    a.ok(!fs.existsSync(dir+'/input'));
  }finally{fs.writeFileSync(dir+'/done','1')}
});
