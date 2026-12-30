'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,app,cwd,dir,run,done,write})=>{
  fs.writeFileSync(cwd+'/.env','PASSWORD=redact-me-sample');
  app.actions=[
    {id:'build',kind:'command',params:[{key:'arg',default:'alpha'}],
      cmd:'echo {{arg}} & echo %PASSWORD% & echo %APP_PARAM_ARG% > out\\sample.html'},
    {id:'fail',kind:'command',cmd:'echo failed 1>&2 & exit /b 7'},
    {id:'gpu',kind:'command',cmd:'echo should-not-run',useGpuQueue:true}
  ];
  write();
  await api('/run',{},403,{'x-real-ip':'192.0.2.1'});
  await api('/run',{cmd:'echo bad'},400);
  await api('/run',{actionId:'absent'},400);
  await api('/run',{actionId:'gpu'},400);
  await api('/run',{params:{arg:'value & echo bad'}},400);
  await api('/run',{params:{cwd:'bad'}},400);
  a.equal((await api('/runs')).runs.length,0);
  const started=await run('build',{arg:'hello'});
  a.equal(started.status,'running');
  const result=await done(started);
  a.equal(result.status,'ok');
  a.match(result.stdout,/hello/);
  a.equal(result.outputView,'sample.html');
  a.equal((await api()).app.latestRun.outputView,'sample.html');
  a.equal(fs.readFileSync(cwd+'/out/sample.html','utf8').trim(),'hello');
  const failed=await done(await run('fail'));
  a.equal(failed.status,'error');
  a.equal(failed.exitCode,7);
  a.match(failed.stderr,/failed/);
  a.equal((await api('/cancel',{})).wasRunning,false);
  a.ok(!fs.readFileSync(dir+'/data/app-runs.json','utf8').includes('redact-me-sample'));
  await api('/send-to-chat',{file:'unknown'},404);
  const copy=await api('/send-to-chat',{file:'sample.html'});
  a.equal(copy.delivered,false);a.match(copy.message,/sample.html/);
  console.log('PASS command success, output, failure, environment masking and rejected inputs');
};
