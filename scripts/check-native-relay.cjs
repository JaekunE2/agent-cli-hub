'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{once}=require('node:events');
const {WebSocketServer}=require(require.resolve('ws',{paths:['./hub']}));
const secret=require('node:crypto').randomUUID(),hubId='chb-test';
const server=require('node:http').createServer(async(req,res)=>{
  let data='';
  for await(const chunk of req)data+=chunk;
  const r=JSON.parse(data);
  const ok=req.url==='/test/api/relay/register'&&r.secret===secret&&r.hubId===hubId;
  res.writeHead(ok?200:403).end('{}');
});
const wss=new WebSocketServer({server,path:'/test/hub-relay/tunnel'});
let socket,reply;
wss.on('connection',ws=>ws.on('message',raw=>{
  const m=JSON.parse(raw);
  if(m.type==='auth'&&m.secret===secret&&m.hubId===hubId){
    socket=ws;ws.send('{"type":"auth_ok"}');
  }else if(m.type==='http_res')reply=m;
}));
process.env.CCD_NATIVE_RELAY='1';
const approval=process.argv.includes('--approval-only');
const sessions=process.argv.includes('--session-only');
function seedRelay(cwd){
  const relayUrl='http://127.0.0.1:'+server.address().port+'/test';
  fs.mkdirSync(cwd+'/.agent-cli-hub',{recursive:true});
  fs.writeFileSync(cwd+'/.agent-cli-hub/chbook-relay.json',JSON.stringify({enabled:true,relayUrl,secret,hubId}));
}
server.listen(0,'127.0.0.1',()=>require('./native-schedule-terminal.cjs')(async({cwd,restart,until,pty,buf,chat})=>{
  const chatCase=process.argv.includes('--chat-only')?await require('./native-chat-relay.cjs')({chat,cwd,pty,until}):null;
  if(!approval&&!sessions)await restart(()=>{
    fs.mkdirSync(cwd+'/data',{recursive:true});
    fs.writeFileSync(cwd+'/data/projects.json',JSON.stringify([{id:'proj',cwd:'private-path',
      tasks:[{id:'review',title:'Ready',version:2,stage:'review',prompt:'private-prompt'}]}]));
    require('./native-history-data.cjs')(cwd,true);
    seedRelay(cwd);
  });
  await until(()=>!!socket);
  let reqId=0,data={};
  if(sessions)return require('./native-session-relay.cjs')({cwd,check});
  if(approval)return require('./native-approval-relay.cjs')({cwd,pty,check,until});
  const term=(await pty('/info')).terms[0];
  data={id:term.id,expectedStartedAt:term.startedAt,inputId:'d'.repeat(32),data:'\x1b[200~relay\x1b[201~'};
  const path='/api/term/stream';
  async function check(role,method,url,status,body=data){
    reply=null;
    socket.send(JSON.stringify({type:'http_req',role,method,path:url,reqId:++reqId,
      headers:{'x-hub-relay-role':'full'},body:Buffer.from(JSON.stringify(body)).toString('base64')}));
    await until(()=>reply);
    assert.equal(reply.reqId,reqId);
    assert.equal(reply.type,'http_res');
    assert.equal(reply.status,status);
    assert(!reply.headers['set-cookie']);
    return JSON.parse(Buffer.from(reply.body,'base64'));
  }
  if(chatCase)return chatCase(check);
  await require('./native-relay-events.cjs')({socket,term,until,pty,check,cwd});
  assert((await check('readonly','GET',path+'?id=live',200)).data.includes('ready'));
  for(const role of ['readonly',undefined,'FULL'])await check(role,'POST',path,403);
  await check('full','GET','/api/auth/cookie',403);
  await check('full','POST','/api/desktop/shutdown',403);
  for(let i=0;i<2;i++)assert((await check('full','POST',path,200)).ok);
  await until(async()=> (await buf()).includes('received'));
  assert.equal(fs.readFileSync(cwd+'/input-count','utf8'),'1');
  await require('./native-relay-viewer.cjs')(socket,term,cwd,until);
},approval||sessions?{seed:seedRelay,skipLive:true}:{}).finally(()=>{wss.close();server.close()}));
