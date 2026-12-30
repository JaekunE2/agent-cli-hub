'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
const check=async({dir,h,key,relay})=>{
  const probe=dir+'/platform-tools/probe';
  a.equal(fs.existsSync(probe),false,'no ADB on startup');
  const headers={'x-token':key,'content-type':'application/json'};
  const get=async body=>{
    const res=await h.api('test-device'+(body?'?screen=1':''),{headers:{...headers,'x-device-session':body||''}});
    a.match(res.headers.get('cache-control'),/no-store/);
    return res;
  };
  const send=async(body,status=200,url='test-device')=>{
    const r=await h.api(url,{method:'POST',headers,body:JSON.stringify(body)});
    a.equal(r.status,status,url);return r.json();
  };
  const {devices}=await(await get()).json();
  a.equal(devices[0].label,'Test Phone');a.equal(devices[1].state,'unauthorized');
  await send({action:'open',id:'locked'},409);
  const {token}=await send({action:'open',id:'usb'});
  const touch={action:'input',token,x:0.5,y:1};
  await send(touch,409);
  const frame=await get(token);
  a.equal(frame.headers.get('content-type'),'image/png');
  a.equal((await frame.arrayBuffer()).byteLength,24);
  await send({...touch,width:201,height:101},409);
  await send(touch);
  await send({...touch,x2:1,y2:0.5});
  const local={send,relay,token};
  await require('./native-device-hud.cjs')(local);
  a.equal((await send({action:'close',token})).ok,true);
  a.equal((await get(token)).status,409);
  const text=fs.readFileSync(probe,'utf8');
  a.match(text,/input tap 50 200/);a.match(text,/input swipe 50 200 100 100 300/);
  a.match(text,/usb shell input keyevent 3/);a.doesNotMatch(text,/watch shell input/);
  console.log('PASS on-demand Android SDK, session, screen, rotation, gestures, HUD phone, local and relay controls');
};
check.relay=true;
check.seed=({dir})=>{
  fs.mkdirSync(dir+'/platform-tools');
  process.env.ANDROID_HOME=dir;
  const env={...process.env,MOCK_ADB:dir+'/platform-tools/adb.exe',MOCK_FILE:path.join(__dirname,'native-device-stub.cs')};
  require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    '$ErrorActionPreference="Stop";Add-Type -Path $env:MOCK_FILE -OutputAssembly $env:MOCK_ADB -OutputType ConsoleApplication'],
    {env,windowsHide:true});
};
require('./check-native-session-isolation.cjs')(check);
