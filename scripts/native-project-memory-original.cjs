'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({host,key,root})=>{
  const request=(body,url='shared-library')=>host.api(url,{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
  const state=await (await request({action:'list'})).json();
  a.ok(state.originals&&state.wikiImport);
  const post=async(body,status=200)=>{
    const r=await request({binding:state.binding,...body});
    a.equal(r.status,status,body.action);
    return r.json();
  };
  const raw=Buffer.from('%PDF-1.4\nsynthetic\n%%EOF');
  const first=raw.subarray(0,8);
  const {upload,size}=await post({action:'chunk',offset:0,chunk:first.toString('base64')});
  a.equal(size,8);
  const next={action:'chunk',upload,offset:size,chunk:raw.subarray(size).toString('base64')};
  await post({...next,offset:0},400);
  a.equal((await post(next)).size,raw.length);
  const text='업로드한 자료';
  const {id}=await post({action:'save',category:'raw',upload,size:raw.length,title:'첨부',text});
  const page=(await post({action:'list'})).pages.find(p=>p.id===id);
  a.equal(page.text,text);
  a.match(page.original,/^[a-f0-9]{64}\.pdf$/);
  const original={action:'original',binding:state.binding,id};
  const got=await request(original);
  a.equal(got.status,200);
  a.equal(got.headers.get('content-type'),'application/octet-stream');
  a.deepEqual(Buffer.from(await got.arrayBuffer()),raw);
  fs.writeFileSync(path.join(root,'data','Hub Wiki','raw','files',page.original),'changed');
  await post(original,400);
  await post({action:'clip',url:'http://127.0.0.1'},400);
  await post({action:'clip',url:'https://example.local'},400);
  await post({action:'ocr',image:'bad'},400);
  a.equal((await request({agent:'codex',question:'',allowReadTools:false,
    fast:true,redactSecrets:true},'transcript/sidechat')).status,400);
  const denied=await host.api('transcript/sidechat',{method:'POST',
    headers:{'x-token':key,'content-type':'application/json','cf-connecting-ip':'192.0.2.1'},
    body:JSON.stringify({agent:'codex',question:'',allowReadTools:true})});
  a.equal(denied.status,403);
};
