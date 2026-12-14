'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {once}=require('node:events'),http=require('node:http');
const {listeners,options}=require('../vpn-listeners');
const funnel=require('../relay-funnel'),https=require('../private-https');
test('VPN selection excludes ordinary LAN and preserves a working port on bind failure',async t=>{
  const nic=[{address:'10.0.0.2'}];
  assert.deepEqual(options({Ethernet:nic,wg0:nic}),{auto:[],wg0:['10.0.0.2']});
  const ip='127.0.0.1';
  const open=async()=>{const s=http.createServer().listen(0,ip);await once(s,'listening');return s};
  const busy=await open(),probe=await open(),port=probe.address().port;
  await new Promise(done=>probe.close(done));
  const vpn=listeners(http.createServer((req,res)=>res.end('ok')),{vpn:'off',port},()=>{},()=>({auto:[ip]}));
  t.after(async()=>{busy.close();await vpn.update({vpn:'off',port})});
  await vpn.update({vpn:'auto',port});
  await assert.rejects(vpn.update({vpn:'auto',port:busy.address().port}));
  await assert.rejects(vpn.update({vpn:'Ethernet',port}));
  assert.equal(await (await fetch('http://'+ip+':'+port,{headers:{connection:'close'}})).text(),'ok');
});
function fake(){
  const cfg={Web:{},TCP:{},AllowFunnel:{}};
  return async a=>{
    if(a[0]==='status')return JSON.stringify({BackendState:'Running',Self:{DNSName:'x.ts.net.'}});
    if(a[1]==='status')return JSON.stringify(cfg);
    const port=a.find(v=>v.startsWith('--https=')).split('=')[1],key='x.ts.net:'+port;
    if(a.at(-1)==='off'){delete cfg.Web[key];delete cfg.TCP[port];delete cfg.AllowFunnel[key];return}
    cfg.Web[key]={Handlers:{'/':{Proxy:a.at(-1)}}};
    cfg.TCP[port]={HTTPS:true};
    if(a[0]==='funnel')cfg.AllowFunnel[key]=true;
  };
}
test('private HTTPS moves independently of the 443 gateway',async()=>{
  const run=fake(),gw={ensure:async()=>true,active:()=>true};
  let port=0;
  const change=n=>https(port,n,7777,p=>port=p,run);
  await change(8443);
  assert.equal((await funnel(gw,'on',run)).active,true);
  await change(9444);
  assert.equal(port,9444);
  assert.equal((await funnel(gw,'status',run)).active,true);
  await change(0);
  await funnel(gw,'off',run);
  await run(['serve','--https=443','http://127.0.0.1:7777']);
  await assert.rejects(funnel(gw,'on',run));
});
