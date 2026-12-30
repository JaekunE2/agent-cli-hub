'use strict';
module.exports=async calls=>{
  const server=require('node:http').createServer(async(req,res)=>{
    let body='';
    for await(const c of req)body+=c;
    const {method,id,params}=JSON.parse(body);
    calls.push({method,id,params,session:req.headers['mcp-session-id']});
    if(method==='notifications/initialized'){res.writeHead(202);return res.end()}
    const data=result=>JSON.stringify({jsonrpc:'2.0',id,result});
    if(method==='initialize'){
      res.setHeader('mcp-session-id','fixture-server');
      return res.end(data({serverInfo:{name:'fixture'},protocolVersion:'2025-06-18'}));
    }
    if(method==='tools/list'){
      const inputSchema={type:'object',properties:{key:{type:'string'}}};
      if(!params.cursor){
        return res.end(data({tools:[{name:'write',inputSchema,annotations:{readOnlyHint:false}},
          {name:'open_web',inputSchema,annotations:{readOnlyHint:true}}],nextCursor:'more'}));
      }
      const payload=data({tools:[{name:'lookup',inputSchema,
        annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}}]});
      res.setHeader('Content-Type','text/event-stream');
      return res.end('data: {"jsonrpc":"2.0","method":"notifications/message"}\r\n\r\ndata: '+payload+'\r\n\r\n');
    }
    if(method==='tools/call')return res.end(data({content:[{type:'text',text:'mock read result'}]}));
    res.writeHead(400);res.end();
  });
  server.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  return server;
};
