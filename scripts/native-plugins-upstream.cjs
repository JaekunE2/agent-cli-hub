'use strict';
const http=require('node:http');
const calls=[];
const fake=http.createServer(async(req,res)=>{
  const chunks=[];
  for await(const b of req)chunks.push(b);
  const url=new URL(req.url,'http://127.0.0.1'),q=url.searchParams;
  const verb=req.method,raw=Buffer.concat(chunks);
  calls.push({url,verb,raw,headers:req.headers});
  const send=b=>res.end(JSON.stringify(b));
  const prefix=url.pathname.startsWith('/test/')?'test':'default';
  const op=url.pathname.split('/api/')[1],path=q.get('path');
  if(op==='tags')return send({models:[{name:'mock'}]});
  if(op==='chat')return send({answer:'ok'});
  if(op==='info')return send({root:prefix,free:5000,total:10000,token:'internal-only'});
  if(op==='list'||op==='search')return send({entries:[
    {name:'note.txt',path:'note.txt',size:4,dir:false},{name:'../excluded',dir:false,path:'../excluded'}
  ]});
  if(op==='file'&&verb==='PUT'){
    if(q.get('overwrite')!=='1')return res.writeHead(409).end();
    return send({path,size:raw.length});
  }
  if(op==='file'&&verb==='GET'){
    if(path==='redirect')return res.writeHead(307,{location:'/never'}).end();
    res.setHeader('content-type','text/html');
    return res.end(prefix+' '+path)
  }
  if(op==='jobs')return send({jobs:[]});
  if(verb==='POST'){
    const b=JSON.parse(raw);
    return send({path:b.path||b.to,job:{state:b.state},trashed:b.path});
  }
  res.writeHead(404).end();
});
fake.calls=calls;
module.exports=fake;
