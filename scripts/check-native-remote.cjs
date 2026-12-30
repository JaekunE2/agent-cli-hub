'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const work=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-remote-'));
const key=randomUUID(),pw=randomUUID(),file=work+'/gpu-servers.json';
async function run(){
  fs.mkdirSync(work+'/data');
  fs.writeFileSync(work+'/.token',key);
  fs.writeFileSync(work+'/config.json',JSON.stringify({gpu:{servers:[
    {id:'base',ssh:'user@example.invalid'},{id:'off',ssh:'guest@host.invalid',remoteCliEnabled:false}
  ]}}));
  fs.writeFileSync(file,JSON.stringify({servers:[],removedIds:[],keep:{v:1}}));
  process.env.CCD_NATIVE_RELAY='0';
  const h=await require('./native-server-fixture.cjs')(work,key,null,null,true);
  try{
    const req=async(p,b,status=200,extra={})=>{
      const r=await h.api(p,{headers:{'x-token':key,'content-type':'application/json',...extra},
        ...(b?{method:'POST',body:JSON.stringify(b)}:{})});
      const data=await r.json().catch(()=>a.fail(`${p} · HTTP ${r.status} · expected JSON`));
      a(!JSON.stringify(data).includes(pw));
      a.equal(r.status,status,p+' '+data.error);
      return data;
    };
    const hosts='remote-cli/hosts',save=(b,c)=>req('gpu/servers',{probe:false,...b},c);
    a.notEqual(h.port,7777);
    await req('remote/quick',null,403);
    await req('remote/quick',{action:'start',minutes:10},403);
    await req('remote/quick',{action:'reconnect',url:'https://fixture.invalid'},403);
    await req('remote/settings',null,403);
    await req('remote/settings',{kind:'https',port:8443},403);
    await req('remote/settings',{kind:'vpn',port:7777,vpn:'auto'},403);
    await req('remote',null,403);
    a(!fs.existsSync(work+'/data/remote-7777.json'));
    await req('dots/relay/funnel',null,403);
    await req('dots/relay/funnel',{action:'on'},403);
    await require('./native-remote-dots.cjs')(req,work);
    await req('plugins/pickle',null,403);
    await req('plugins/pickle/config',{port:7792},403);
    await req('plugins/pickle/assistant',{name:'bird',op:'link'},403);
    a(!fs.existsSync(work+'/data/plugins/pickle'));
    const first=await req(hosts);
    a.equal(first.hosts.length,1);
    a.equal(first.nativeRemote,true);
    await req('term/remote-reattach',{id:'404'},409);
    await req('term/remote-reattach',{id:'404'},403,{'x-forwarded-host':'remote.invalid'});
    await req('term/new',{kind:'codex',remoteHost:'off'},403);
    await req('term/new',{kind:'codex',remoteHost:'unknown'},404);
    await req('term/new',{kind:'agy',remoteHost:'base'},400);
    await req('term/new',{kind:'codex',remoteHost:'base',skipPermissions:true},400);
    await req('term/new',{kind:'claude',remoteHost:'base',account:'local'},400);
    await req('term/new',{kind:'codex',remoteHost:'base',remoteCwd:'../escape'},400);
    a.equal((await req(hosts+'?all=1')).hosts.length,2);
    await req(hosts,null,403,{'x-hub-relay-role':'full'});
    await req('gpu/servers',{id:'base',action:'delete'},403,{'x-forwarded-for':'127.0.0.1'});
    await save({id:'local',ssh:'bad'},400);
    await save({ssh:'-oProxyCommand=x'},400);
    await save({ssh:'user@fixture.invalid',port:-1},400);
    await save({ssh:'user@fixture.invalid',remotePaths:'../escape'},400);
    const {id}=await save({name:'Build Node',ssh:'user@fixture.invalid',port:'2222',password:pw,
      remotePaths:'/test\n/work\n/test',auto:true});
    a.equal(id,'build-node');
    a(!fs.readFileSync(file,'utf8').includes(pw));
    const row=await req('gpu/remote?host='+id);
    a.equal(row.authMode,'password');a.equal(row.hasPassword,true);a.equal(row.port,2222);
    a.deepEqual(row.remotePaths,['/test','/work']);
    await save({id,ssh:'user@another.invalid'},409);
    await save({id,clearPassword:true});
    a.equal((await req('gpu/remote?host='+id)).hasPassword,false);
    await save({id:'base',action:'delete'});
    a.deepEqual((await req(hosts)).hosts.map(s=>s.id),[id]);
    await save({id,action:'delete'});
    a.equal(JSON.parse(fs.readFileSync(file,'utf8')).keep.v,1);
    await req('remote-cli/install',{id:'off',cli:'codex'},403);
    await req('remote-cli/probe',{id:'unknown'},404);
    await require('./native-remote-queue.cjs')(req,work,h.port);
    await require('./native-remote-cli.cjs')(work,key);
    console.log('PASS native local remote hosts, validation, credential binding and relay isolation');
  }finally{await h.stop(true)}
}
run().then(()=>fs.rmSync(work,{recursive:true,force:true})).catch(e=>{console.error(e.message);process.exitCode=1});
