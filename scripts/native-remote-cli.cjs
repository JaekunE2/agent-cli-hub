'use strict';
const a=require('node:assert/strict'),path=require('node:path'),http=require('node:http');
const exec=require('node:util').promisify(require('node:child_process').execFile);
module.exports=async (cwd,token)=>{
  const cli=path.resolve('dist/native-target',process.env.HUB_NATIVE_DEV==='1'?'debug':'release','ccd.exe');
  const calls=[];
  const server=http.createServer(async(req,res)=>{
    if(req.headers['x-token']!==token)return res.writeHead(403).end();
    let body='';for await(const buf of req)body+=buf;
    const b=JSON.parse(body||'{}');
    const p=req.url.split('?')[0].slice(9);
    calls.push([p,b,req.url]);
    const row={status:'granted',gpu:'fixture:1',gpuIndex:1,id:'g1-fake'};
    const data=req.url.startsWith('/api/dots/')?require('./native-remote-dot-cli.cjs').response:
        req.url.startsWith('/api/plugins/pickle')?require('./native-remote-pickle.cjs').response:p==='plan'?{gpus:[{name:'test',totalMB:512}]}:
        p==='follow'?{offset:3,output:'ok!',exitCode:0}:row;
    res.end(JSON.stringify(data));
  });
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const env={...process.env,CCD_PORT:String(server.address().port),CCD_TOKEN:token,
      LOCALAPPDATA:cwd,HOME:cwd,USERPROFILE:cwd,HUB_DIR:cwd};
    delete env.CCD_BASE;
    const run=async(...args)=>(await exec(cli,['gpu',...args],{cwd,env,windowsHide:true})).stdout.trim();
    a.equal(JSON.parse(await run('plan','--mem','8G','--json')).gpus[0].totalMB,512);
    a(calls.at(-1)[2].includes('mem=8G'));
    await run('est','g1-fake','1h30m');
    a.equal(calls.at(-1)[1].est,'1h30m');
    await run('off','fixture');
    a.equal(calls.at(-1)[1].enabled,false);
    await run('request','--exclusive','--gpu','fixture');
    a.equal(calls.at(-1)[1].exclusive,true);
    a.equal(calls.at(-1)[1].heartbeat,false);
    await a.rejects(run('run','--gpu','auto','--mem','8G','--','fixture-missing'));
    a.equal(await run('run','--gpu','fixture','--mem','8G','--','fixture-missing','--units','2'),'ok!');
    a.deepEqual(calls.slice(-3).map(x=>x[0]),['request','execute','follow']);
    a.deepEqual(calls.at(-2)[1].command,['fixture-missing','--units','2']);
    for(const [module,op] of [['nas','push'],['delta','stage']]){
      await exec(cli,[module,op,'.','--node','test-1','--dry'],{cwd,env,windowsHide:true});
      a.equal(calls.at(-1)[0],'storage');
      a.equal(calls.at(-1)[1].action,op);
      a.equal(calls.at(-1)[1].dry,true);
    }
    await require('./native-remote-pickle.cjs')(exec,cli,cwd,env,calls);
    await require('./native-remote-dot-cli.cjs')(exec,cli,cwd,env,calls);
    await run('release','g1-fake');
    a.equal(calls.at(-1)[1].byUser,true);
  }finally{await new Promise(r=>server.close(r))}
};
