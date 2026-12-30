'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),a=require('node:assert/strict');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const key=require('node:crypto').randomUUID(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-plugins-'));
const cli=require('./native-structured-cli.cjs');
const fake=require('./native-plugins-upstream.cjs');
async function run(){
  process.env.HUB_NATIVE_DEV='1';
  fake.listen(0,'127.0.0.1');await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port;
  const config={mobileWeb:false,driveUrl:url,drives:{test:{label:'test',url:url+'/test'}}};
  const focus=process.argv[2]||'drives';
  if(focus==='apps')require('./native-plugins-apps.cjs').setup(dir,config,url);
  if(focus==='calls')require('./native-plugins-calls.cjs').setup(dir,config);
  if(focus==='cleanup')require('./native-plugins-cleanup.cjs').setup(dir,config);
  fs.mkdirSync(dir+'/data',{recursive:true});fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(dir+'/config.json',JSON.stringify(config));
  require('./native-plugins-assets.cjs')(dir);
  const host=await cli.start(dir,key);
  try{
    const cmd=async(...args)=>{
      const env={HUB_DIR:dir,CCD_PORT:String(host.port),CCD_TOKEN:key,SystemRoot:process.env.SystemRoot};
      const p=exec(path.resolve('dist/native-target/debug/ccd.exe'),args,{cwd:dir,env,windowsHide:true});
      p.child.stdin.end();
      return (await p).stdout.trim();
    };
    const api=async(body,status=200,q={},extra={},route)=>{
      const r=await host.api(route+'?'+new URLSearchParams(q),{method:body?'POST':'GET',
        headers:{'x-token':key,'content-type':'application/json',...extra},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5000)});
      const data=await r.json();
      a.equal(r.status,status,route+' '+(data.error||''));return data;
    };
    const shared={dir,key,host,api,cmd,fake,base:'http://127.0.0.1:'+host.port};
    if(focus==='apps')return await require('./native-plugins-apps.cjs').run(shared);
    if(focus==='calls')return await require('./native-plugins-calls.cjs').run(shared);
    if(focus==='cleanup')return await require('./native-plugins-cleanup.cjs').run(shared);
    if(focus==='requests')return await require('./native-plugins-requests.cjs')(shared);
    a.equal(focus,'drives');
    await require('./native-plugins-drives.cjs')(shared);
  }finally{await cli.stop(host,dir)}
}
run().catch(e=>{console.error(e.message,e.stack?.split('\n').find(l=>l.includes('native-plugins-')));process.exitCode=1}).finally(()=>{
  fake.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('native-plugins-'))
    fs.rmSync(dir,{recursive:true,force:true});
});
