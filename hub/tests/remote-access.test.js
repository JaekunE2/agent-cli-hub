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
test('Serve disabled surfaces a trusted setup link without changing the port',async t=>{
  const {createTailnetAccess,serveSetup}=require('../tailnet-access');
  const admin='https://login.tailscale.com/f/serve?node=test';
  const error={stdout:'Serve is not enabled on your tailnet.\nTo enable, visit:\n'+admin};
  assert.equal(serveSetup({stderr:error.stdout.replace('login.tailscale.com','wrong.example')}),'https://login.tailscale.com/admin/dns');
  const base=fake();
  const run=async args=>{if(args.includes('--bg'))throw error;return base(args)};
  const access=createTailnetAccess({hubPort:7777,servePort:8443,run});
  await access.refresh();
  assert.equal(access.get().setupUrl,admin);
  assert.deepEqual(access.get().urls,[]);
  assert.deepEqual(access.relayFrameOrigins(),['https://x.ts.net:8443']);
  await assert.rejects(https(8443,8443,7777,()=>assert.fail(),run),/Tailscale Serve/);
});
test('relay embedding excludes inactive, occupied and public Serve endpoints',async()=>{
  const {createTailnetAccess}=require('../tailnet-access');
  const key='x.ts.net:8443';
  for(const mode of ['Stopped','occupied','public','private']){
    const run=async args=>{
      if(args[0]==='status')return JSON.stringify({BackendState:mode==='Stopped'?mode:'Running',Self:{DNSName:'x.ts.net.'}});
      const Proxy='http://127.0.0.1:'+(mode==='occupied'?9999:7777);
      return JSON.stringify({Web:{[key]:{Handlers:{'/':{Proxy}}}},AllowFunnel:{[key]:mode==='public'}});
    };
    const access=createTailnetAccess({hubPort:7777,servePort:8443,run});
    await access.refresh();
    assert.deepEqual(access.relayFrameOrigins(),mode==='private'?['https://'+key]:[],mode);
  }
});
test('offline relay keeps only explicitly pinned HTTPS origins across a tailnet change',async()=>{
  const {createTailnetAccess}=require('../tailnet-access');
  const origin='https://office.example.ts.net:8443';
  const pinnedOrigins=[origin,origin,'https://*.ts.net','http://a.ts.net',origin+'/bad',
    'https://x.ts.net.evil','https://x.ts.net:99999',"https://x.ts.net 'none'",null];
  const run=async()=>JSON.stringify({BackendState:'Stopped'});
  const access=createTailnetAccess({hubPort:7777,servePort:8443,pinnedOrigins,run});
  await access.refresh();
  assert.deepEqual(access.relayFrameOrigins(),[origin]);
  assert.deepEqual(access.get().urls,[]);
});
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
