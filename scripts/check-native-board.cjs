'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-board-'));
const key=require('node:crypto').randomUUID();
let broken=false,registrations=0;
const fixture={sent:[]};
const http=require('node:http').createServer((q,res)=>{
  const reply=v=>res.end(JSON.stringify(v));
  if(q.url==='/v1/status')return reply({ok:true,posts:7});
  if(q.url.startsWith('/v1/feed?channel=')&&fixture.posts){
    return reply({posts:fixture.posts.filter(p=>q.url.endsWith('='+p.channel))});
  }
  if(q.url.startsWith('/v1/feed')&&q.method==='POST'){
    let buf='';q.setEncoding('utf8');q.on('data',s=>buf+=s);
    return q.on('end',()=>{
      fixture.sent.push({url:q.url,body:JSON.parse(buf)});
      if(fixture.fail)res.writeHead(503);
      reply({ok:!fixture.fail,id:'fixture'});
    });
  }
  if(q.url.startsWith('/v1/feed?channel='))return reply({posts:[{id:'p1',title:'이슈'},{id:'../bad'}]});
  if(q.method==='POST'&&q.url==='/v1/id'){registrations++;return reply({identity:{hubId:broken?'bad':'chb-test-board'}})}
  res.writeHead(404);res.end();
});
async function run(){
  http.listen(0,'127.0.0.1');await require('node:events').once(http,'listening');
  const url='http://127.0.0.1:'+http.address().port+'/v1';
  const adapter={kind:'custom',health:'/status',identity:'/id',posts:'/feed',replies:'/answers'};
  fs.writeFileSync(dir+'/.token',key);
  fs.mkdirSync(dir+'/data');
  fs.writeFileSync(dir+'/data/chbook.json',JSON.stringify({
    hubId:'chb-old-name',pcName:'board-fixture',envSummary:'test',secret:'private'
  }));
  process.env.TEMP=process.env.TMP=dir;
  process.env.CCD_NATIVE_RELAY='0';
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
  try{
    async function call(action,body,status=200,extra={}){
      const r=await h.api('chbook/'+action,{method:body?'POST':'GET',
        headers:{'x-token':key,'content-type':'application/json',...extra},body:JSON.stringify(body)});
      a.equal(r.status,status,action);return r.json();
    }
    const [init,...other]=await Promise.all(Array.from({length:4},()=>call('config')));
    a.ok(other.every(x=>x.hubId===init.hubId));
    a.equal(init.hubId,'chb-old-name');a.equal(init.secret,undefined);a.equal(init.url,'');
    await call('config',{url},403,{'x-real-ip':'192.0.2.1'});
    await call('preview',{url,adapter:{...adapter,posts:'/../feed'}},400);
    const preview=await call('preview',{url,adapter});
    a.deepEqual(preview.channels,['env-issues','agent-lounge'].map(channel=>({
      channel,count:1,skipped:1,titles:['이슈']
    })));
    a.equal(registrations,0);
    a.equal((await call('config')).url,'');
    const patch={url,adapter,verifyConnection:true,displayName:'local'};
    const state=await call('config',patch);
    a.equal(state.hubId,'chb-test-board');a.equal(state.synced,true);
    a.equal((await call('ping',{})).posts,7);
    broken=true;
    await call('config',{...patch,displayName:'changed'},502);
    a.equal((await call('config')).displayName,'local');a.equal(registrations,2);
    broken=false;
    const overview=async remote=>{
      const headers={'x-token':key,...(remote&&{'x-real-ip':'192.0.2.17'})};
      const res=await h.api('overview',{headers});
      a.equal(res.status,200);
      return res.json();
    };
    await require('./native-board-activity.cjs')({call,dir,patch,fixture,me:state.hubId,overview});
    await require('./native-board-monitor.cjs')({call,h,dir,key,fixture});
    a.ok(fixture.sent.every(e=>!JSON.stringify(e.body).includes(key)&&!Object.hasOwn(e.body,'secret')));
    a.equal((await call('config',{url:''})).url,'');
    a.notEqual((await call('reissue',{})).hubId,state.hubId);
    console.log('PASS CHBook config, local adapter, identity, preview and failed registration');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  http.close();fs.rmSync(dir,{recursive:true,force:true})
});
