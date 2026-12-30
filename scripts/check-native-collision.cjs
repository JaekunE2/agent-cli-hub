'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {once}=require('node:events'),{spawn}=require('node:child_process');
const assert=require('node:assert/strict');
async function run(){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'native-collision-'));
  const credential=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),credential,{flag:'wx',mode:0o600});
  let connections=0;
  const other=require('node:net').createServer(socket=>{connections++;socket.end()});
  other.listen(0,'127.0.0.1');
  await once(other,'listening');
  try{
    const env={...process.env,CCD_PORT:'0',CCD_PTY_PORT:String(other.address().port)};
    delete env.CCD_PTY_PID;
    const host=spawn(path.resolve('dist/native-target/release/hub-server.exe'),[],{
      cwd,env,windowsHide:true,stdio:['ignore','ignore','pipe']
    });
    let error='';
    host.stderr.on('data',chunk=>error+=chunk);
    const [code]=await once(host,'close');
    assert.notEqual(code,0);
    assert(!error.includes(credential));
    assert(error.includes('ptyhost.exe')||error.includes('Cannot inspect PTY listener'));
    assert.equal(connections,0);
    console.log('Conflicting PTY port rejected before any HTTP request');
  }finally{
    other.close();
    fs.unlinkSync(path.join(cwd,'.token'));
    fs.rmdirSync(cwd);
  }
}
run();
