'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

module.exports=async fixture=>{
  const {cwd,port,stream,pty,until}=fixture;
  const headers={'x-token':fs.readFileSync(cwd+'/.token','utf8'),'content-type':'application/json'};
  const url='http://127.0.0.1:'+port+'/api/';
  const overview=async(rows='new')=> (await fetch(url+'overview?rows='+rows,{headers})).json();
  a.equal((await overview()).features.streamReceipts,true);
  const first=(await pty('/info')).terms[0];
  const original={id:first.id,expectedStartedAt:first.startedAt,expectedSessionId:first.meta.sessionId};
  const inputId='b'.repeat(32),ok={ok:true,inputId};
  const reject=async(response,code)=>{
    a.equal(response.status,409);
    const result=await response.json();
    a.equal(result.code,code);
    a.equal(result.ok,false);
    a.equal(result.data,undefined);
  };
  const send=(scope,data,extra={})=>stream({...scope,inputId,data,...extra},true);
  await reject(await send(original,'x',{expectedStartedAt:null}),'TERMINAL_CHANGED');
  await reject(await send(original,'x',{inputId:'bad'}),'INVALID_DELIVERY_ID');
  await reject(await send(original,'😀'.repeat(200001)),'INPUT_FAILED');
  await reject(await send(original,''),'INPUT_FAILED');
  for(const r of await Promise.all([send(original,'\r'),send(original,'\r')]))
    a.deepEqual(await r.json(),ok);
  a.deepEqual(await(await stream({...original,inputId})).json(),ok);

  const target=await require('./native-input-receipts-scope.cjs')({...fixture,original,inputId,url,headers,reject});
  a.equal((await stream({...target,cols:81,rows:26},true)).status,200);
  const text='abcdefghij\x1b[A\x1b[D';
  for(const data of [...'abcdefghij','\x1b[A','\x1b[D'])
    a.equal((await stream({...target,data},true)).status,200);
  const typed=()=>fs.readFileSync(cwd+'/typed','utf8').replaceAll('\n','\r');
  await until(()=>fs.existsSync(cwd+'/typed')&&typed()===text);
  const receipt=()=>send(target,'\r');
  a.deepEqual(await(await receipt()).json(),ok);
  await until(()=>typed()===text+'\r');
  const before=await pty('/buf?id=live');
  const snapshot=await overview();
  a.ok(snapshot.rowRevision);
  a.deepEqual(await(await receipt()).json(),ok);
  a.deepEqual(await(await stream({...target,inputId})).json(),ok);
  await reject(await send(target,'different'),'DELIVERY_CONFLICT');
  a.deepEqual(await pty('/buf?id=live'),before);
  a.equal(typed(),text+'\r');
  a.ok(!JSON.stringify(snapshot).includes(inputId));
  const reused=await overview(snapshot.rowRevision);
  a.deepEqual(reused.terms,[0]);
  a.equal(reused.rowBase,snapshot.rowRevision);
  console.log('PASS Rust HTTP generation, session, delayed keys, resize, private receipts and one submission');
};
