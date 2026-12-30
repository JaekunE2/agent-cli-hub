'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,dir})=>{
  const root=path.join(dir,'vault-probe');
  fs.mkdirSync(root);
  const route=(k,body,status=200)=>api(body,status,{},{},'vault'+k);
  await route('/dir',{vaultDir:root});
  const calls=[];
  const server=require('node:http').createServer(async(req,res)=>{
    let raw='';
    for await(const c of req)raw+=c;
    const b=JSON.parse(raw);
    calls.push([req.url,b.method,req.headers['mcp-session-id'],req.headers['mcp-protocol-version']]);
    if(req.url==='/redirect'){res.writeHead(307,{location:'/unexpected'});return res.end()}
    if(req.url==='/large')return res.end(' '.repeat(65537));
    if(b.method==='notifications/initialized'){res.writeHead(202);return res.end()}
    const data=JSON.stringify({id:1,jsonrpc:'2.0',result:{protocolVersion:'2025-06-18',serverInfo:{name:'fixture'}}});
    res.setHeader('mcp-session-id','fixture-session');
    if(req.url==='/sse'){
      res.setHeader('Content-Type','text/event-stream');
      res.write(':ignore\r\n\r\ndata: '+data.slice(0,7));
      return res.end(data.slice(7)+'\r\n\r\n');
    }
    res.end(data);
  });
  server.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  try{
    const target='http://127.0.0.1:'+server.address().port;
    const save=url=>route('/mcp',{name:'test',action:'save',url,targets:['local'],sync:false});
    for(const p of ['/json','/sse','/redirect','/large']){
      const data=await save(target+p);
      a.equal(data.state.mcps[0].check,undefined);
      const before=calls.length;
      const {preview}=await route('/mcp/preview',{name:'test',preview:true});
      a.ok(preview.proof&&preview.label);
      a.equal(calls.length,before);
      const payload={name:'test',proof:preview.proof,confirmed:true};
      const r=await route('/mcp/check',payload);
      await route('/mcp/check',payload,403);
      const ok=['/json','/sse'].includes(p);
      a.equal(r.check.ok,ok);
      if(ok)a.deepEqual(calls.at(-1),[p,'notifications/initialized','fixture-session','2025-06-18']);
      a.deepEqual((await route('',null)).mcps[0].check,r.check);
    }
    await save('https://example.invalid/mcp');
    await route('/mcp/check',{name:'test'},403);
    a.equal(calls.length,6);
    a.ok(calls.every(c=>['initialize','notifications/initialized'].includes(c[1])));
  }finally{server.close()}
};
