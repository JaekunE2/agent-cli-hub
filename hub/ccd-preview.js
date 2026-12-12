'use strict';
const fs=require('node:fs');

module.exports=async function preview(api,pos,flags,self) {
  const request=async input=>{
    const data=await api('/api/preview',input);
    if (data.error) throw Error(data.error);
    return data;
  };
  const id=String(flags.session || self || '').replace(/^t:/,'');
  if (!/^\d+$/.test(id)) throw Error('ccd preview --session t:ID --file scenario.json [--record]');
  const overview=await api('/api/overview');
  const term=overview.terms?.find(t=>String(t.id)===id && t.exited===null);
  if (!term?.startedAt) throw Error('실행 중인 Hub 터미널을 지정하세요.');
  const scope={term:id,startedAt:term.startedAt};
  if (pos[1]==='history') return console.log(JSON.stringify(await request({...scope,op:'history'}),null,2));
  const options={...scope,dynamic:flags['node-app']===true,record:flags.record===true,pause:flags.pause===true};
  const print=result=>{
    console.log(JSON.stringify(result,null,2));
    if (!result.passed) process.exitCode=1;
  };
  if(pos[1]==='replay')return print(await request({...options,op:'replay',id:pos[2]}));
  if (!flags.file || !fs.statSync(flags.file).isFile() || fs.statSync(flags.file).size>24000) throw Error('24KB 이하의 시나리오 파일을 지정하세요.');
  let scenario;
  try {scenario=JSON.parse(fs.readFileSync(flags.file,'utf8').replace(/^\uFEFF/,''));}
  catch {throw Error('시나리오 JSON 형식을 확인하세요.');}
  print(await request({...options,op:'scenario',entry:scenario.entry,actions:scenario.actions,expected:scenario.expected}));
};
