'use strict';
const {WebSocketServer}=require(require.resolve('ws',{paths:['./hub']}));
const {once}=require('node:events');
module.exports=async function mock(){
  const secrets=new Map(),id='chb-existing',device='phone-1';
  const state={registers:0,connections:new Set(),reads:0,revoked:false,pairPath:'/pair/123-456'};
  const server=require('node:http').createServer(async(req,res)=>{
    const [,base,,kind,action,hub,dev]=req.url.split('/');
    const send=(body,status=200)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(body));
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const data=JSON.parse(raw||'{}');
    if(kind!=='relay')return send({},404);
    if(action==='register'&&data.hubId===id&&data.secret?.length>=32){
      secrets.set(base,data.secret);state.registers++;
      return send({ok:true});
    }
    if(!secrets.has(base)||req.headers['x-relay-secret']!==secrets.get(base))return send({},403);
    if(action==='status'&&hub===id){
      state.connections.add(req.socket);
      state.reads++;
      return send({online:true,devices:state.revoked?[]:[{id:device,label:'mobile',role:'readonly',private:'hidden'}]});
    }
    if(action==='pair-code'&&data.hubId===id){
      state.lastPair=data;
      return send({code:'123-456',pairPath:state.pairPath,expiresAt:Date.now()+30000,private:'hidden'});
    }
    if(req.method==='DELETE'&&action==='devices'&&hub===id&&dev===device){
      state.revoked=true;return send({ok:true});
    }
    send({},404);
  });
  const wss=new WebSocketServer({server});
  wss.on('connection',(ws,req)=>ws.once('message',raw=>{
    const m=JSON.parse(raw),base=req.url.split('/')[1];
    if(base==='bad'||m.hubId!==id||m.secret!==secrets.get(base))return ws.send('{"type":"denied"}');
    state.socket=ws;
    ws.send('{"type":"auth_ok"}');
  }));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  state.base='http://127.0.0.1:'+server.address().port;
  state.rotated=()=>secrets.get('one')!==secrets.get('bad')&&secrets.get('one')!==secrets.get('two');
  state.close=()=>{wss.close();server.close()};
  return state;
}
