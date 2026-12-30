'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{once}=require('node:events');
const {WebSocketServer}=require('../hub/node_modules/ws');
const secret=require('node:crypto').randomUUID(),hubId='chb-ui-test';
const server=require('node:http').createServer(async(req,res)=>{
  let data='';
  for await(const chunk of req)data+=chunk;
  const r=JSON.parse(data);
  res.writeHead(r.secret===secret&&r.hubId===hubId?200:403).end('{}');
});
const wss=new WebSocketServer({server,path:'/hub-relay/tunnel'});
const cwd=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'native-ui-'));
const key=require('node:crypto').randomUUID();
const jobs=new Map();
let next=0;
async function run(){
  process.env.CCD_NATIVE_RELAY='1';
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const relayUrl='http://127.0.0.1:'+server.address().port;
  fs.mkdirSync(cwd+'/.agent-cli-hub');
  fs.writeFileSync(cwd+'/.agent-cli-hub/chbook-relay.json',JSON.stringify({enabled:true,relayUrl,secret,hubId}));
  fs.writeFileSync(cwd+'/.token',key);
  const {revision}=require('./native-check-assets.cjs')().ui(cwd);
  const connected=once(wss,'connection').then(async([ws])=>[ws,(await once(ws,'message'))[0]]);
  const apps=process.argv.includes('--webapps-only')&&require('./native-plugins-relay-apps.cjs');
  if(apps)apps.setup(cwd);
  const kit=process.argv.includes('--kit-only');
  const host=await require('./native-server-fixture.cjs')(cwd,key,null,null,true,kit);
  try{
    const [ws,auth]=await connected;
    assert(JSON.parse(auth).secret===secret);
    ws.on('message',raw=>{
      const m=JSON.parse(raw);
      jobs.get(m.reqId)?.(m);
    });
    ws.send('{"type":"auth_ok"}');
    const get=(path,headers={},method='GET',role='readonly',body='')=>new Promise((resolve,reject)=>{
      const reqId=++next;
      const expiry=setTimeout(()=>{jobs.delete(reqId);reject(Error('No response '+path.split('?')[0]))},8000);
      jobs.set(reqId,m=>{
        clearTimeout(expiry);jobs.delete(reqId);
        resolve({status:m.status,headers:m.headers,body:Buffer.from(m.body,'base64')});
      });
      ws.send(JSON.stringify({reqId,path,type:'http_req',method,role,body,headers}));
    });
    if(apps)return await apps.check(get);
    if(process.argv.includes('--office-only'))return await require('./native-office-check.cjs')({host,key,cwd,get});
    if(process.argv.includes('--memory-only')){
      return await require('./native-memory-relay.cjs')({host,get,key,cwd});
    }
    if(process.argv.includes('--artifacts-only')){
      return await require('./native-artifact-reviews.cjs')({host,get,key,cwd});
    }
    if(process.argv.includes('--code-only')){
      const fixture={host,get,key,cwd};
      return await require('./native-code.cjs')(fixture,await require('./native-git-sample.cjs')(fixture));
    }
    if(process.argv.includes('--git-write-only')){
      const fixture={host,get,key,cwd};
      return await require('./native-git-write.cjs')(fixture,await require('./native-git-sample.cjs')(fixture));
    }
    if(process.argv.includes('--git-only')){
      const fixture={host,get,key,cwd};
      const data=await require('./native-git-api.cjs')(fixture);
      await require('./native-git-target.cjs')(fixture,data,data.req,
        async term=>{
          if(process.argv.includes('--git-ui-only'))return require('./native-git-ui.cjs')(fixture,data,term);
          if(process.argv.includes('--target-only'))return;
          await require('./native-git-ui.cjs')(fixture,data,term);
          await require('./native-git-write.cjs')(fixture,data,term);
        });
      return;
    }
    if(process.argv.includes('--input-only'))return await require('./native-http-input.cjs')({host,get,key});
    if(process.argv.includes('--work-only'))return await require('./native-work-summary.cjs')({host,get,cwd,key});
    if(process.argv.includes('--smart-only'))return await require('./native-smart-health.cjs')({host,cwd,get,key,relayUrl,hubId});
    if(kit)return await require('./native-converter.cjs')({host,get,key,cwd});
    if(process.argv.includes('--surfaces-only'))return await require('./native-surface-parity.cjs')({host,get,key,cwd});
    await require('./native-relay-page.cjs')(get,revision,key);
  }finally{await host.stop(true)}
}
run().catch(e=>{console.error(String(e.stack||e).replaceAll(key,"[fixture]").replaceAll(secret,"[fixture]").slice(0,1200));process.exitCode=1}).finally(()=>{
  wss.close();server.close();const path=require('node:path');
  assert.equal(path.dirname(cwd),path.resolve(require('node:os').tmpdir()));
  assert(/^native-ui-[a-z0-9]+$/i.test(path.basename(cwd))&&!fs.lstatSync(cwd).isSymbolicLink());
  fs.rmSync(cwd,{recursive:true,force:true,maxRetries:9,retryDelay:150});
});
