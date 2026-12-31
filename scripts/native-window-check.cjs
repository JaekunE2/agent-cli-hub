'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const {once}=require('node:events');

(async()=>{
  const root=fs.realpathSync(process.argv[2]);
  assert.equal(path.basename(root),'native-check');
  const temp=fs.realpathSync(require('node:os').tmpdir());
  assert.ok(root.startsWith(path.resolve('dist')+path.sep) ||
    (path.dirname(path.dirname(root))===temp && /^hub-verify-[0-9a-f-]{36}$/.test(path.basename(path.dirname(root)))));
  const hub=path.join(root,'hub'),exe=path.join(root,'native-smoke.exe');
  const resume=fs.existsSync(path.join(root,'disconnected/hub/data/projects.json'));
  assert.ok(fs.existsSync(exe)&&resume===fs.existsSync(path.join(hub,'.token')));
  const home=fs.mkdtempSync(path.join(root,'testuser-')),source=path.join(root,'fixture','hub');
  if(!resume){
    fs.mkdirSync(path.join(source,'data'),{recursive:true});
    for(const file of ['server.js','ptyhost.js'])fs.writeFileSync(path.join(source,file),'');
    fs.writeFileSync(path.join(source,'session-groups.json'),JSON.stringify({
      groups:[{id:'install',name:'Install',note:'InstalledWiki'}]
    }));
    fs.writeFileSync(path.join(source,'data/schedules.json'),JSON.stringify({
      schemaVersion:1,seq:1,manualRequests:{},runs:[],schedules:[
        {id:'timer',state:'active',revision:1,target:{},trigger:{kind:'event'},nextRunAt:null}]
    }));
    fs.writeFileSync(path.join(source,'data/ui-prefs.json'),JSON.stringify({
      theme:'neural',neuralMode:'particle',neuralFlow:'still',vfx:'subtle',
      desktopLayout:{'ach-side-width':'332','ach-font':'mono','ach.dockOrder.v1':'["chat","term"]'}
    }));
    fs.writeFileSync(path.join(source,'data/projects.json'),JSON.stringify({projects:[
      {id:'native',name:'NativeFixture',cwd:home,tasks:[],autopilot:true}
    ]}));
  }
  const ports=[];
  for(let i=0;i<2;i++){
    const sock=net.createServer();
    sock.listen(0,'127.0.0.1');
    await once(sock,'listening');
    assert.ok(sock.address().port>10000);
    ports.push(sock.address().port);
    await new Promise(resolve=>sock.close(resolve));
  }
  assert.notEqual(...ports);
  const local=path.join(home,'AppData','Local'),roaming=path.join(home,'AppData','Roaming');
  for(const dir of [local,roaming])fs.mkdirSync(dir,{recursive:true});
  const env={USERPROFILE:home,HOME:home,LOCALAPPDATA:local,APPDATA:roaming,TEMP:home,TMP:home,
    WEBVIEW2_USER_DATA_FOLDER:path.join(home,'webview'),SystemRoot:process.env.SystemRoot,
    ComSpec:process.env.ComSpec,Path:process.env.Path,CCD_PORT:String(ports[0]),
    CCD_PTY_PORT:String(ports[1]),ACH_LANG:'ko',WINDIR:process.env.WINDIR};
  for(let run=Number(resume);run<2;run++){
    const child=spawn(exe,['--ignored','--exact','window_smoke::native_import','--nocapture'],
      {env,cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
    console.log('Test PID and ports',child.pid,ports);
    let output='';
    for(const pipe of [child.stdout,child.stderr])pipe.on('data',data=>{output+=data});
    const [code]=await once(child,'close');
    for(const line of output.split(/\r?\n/)){
      if(/^(Passed:|Window test:|Test shutdown:|test result:|thread |test window_smoke)/.test(line))
        console.log(line.replace(/[?&]t=[^\s]+/g,'').slice(0,200));
    }
    assert.equal(code,0);
    assert.ok(output.includes('Passed: imported project'));
    const read=name=>JSON.parse(fs.readFileSync(path.join(hub,name)));
    assert.equal(read('session-groups.json').groups[0].note,'InstalledWiki');
    assert.equal(read('data/schedules.json').schedules[0].state,'paused');
    if(run)assert.ok(output.includes('Passed: source unavailable on restart'));
  }
})().catch(e=>{console.error(e.code||e.name);process.exitCode=1});
