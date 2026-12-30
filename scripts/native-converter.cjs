'use strict';
const a=require('node:assert/strict');
module.exports=async({host,get,key,cwd})=>{
  const url='converter-kit?op=';
  const info=await (await host.api(url+'status')).json();
  await require('./native-organize.cjs')({host,get,key});
  a(info.filee,'Installed Filee engine missing');
  const input=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  if(info.jellyInstalled){
    a.equal(info.jelly,true);
    await require('./native-jelly.cjs')({host,get,key},input);
  }
  const req=url+'run&ext=png&to=jpg';
  const headers={'x-hub-convert':'1'};
  const targets=await host.api(url+'targets&ext=png');
  a.equal(targets.status,200);
  a((await targets.json()).targets.includes('jpg'));
  const local=(request,extra)=>host.api(request,{method:'POST',headers:{'x-token':key,...extra},body:input});
  a.equal((await local(req)).status,403);
  a.equal((await local(req+'&ext=../png',headers)).status,400);
  a.equal((await local(req.replace('jpg','no_such'),headers)).status,400);
  const out=await local(req,headers);
  a.equal(out.status,200);
  a.equal(out.headers.get('x-output-format'),'jpg');
  const bytes=Buffer.from(await out.arrayBuffer());
  a.equal(bytes.readUInt16BE(0),0xffd8);
  // Keep the test relay responsive while the CLI fixture runs synchronous child processes.
  const cli=require('node:child_process').spawn(process.execPath,[require.resolve('./native-convert-cli.cjs'),
    cwd,input.toString('base64'),bytes.toString('base64'),String(info.jellyInstalled)],{stdio:'inherit',windowsHide:true});
  const [code]=await require('node:events').once(cli,'exit');
  a.equal(code,0);
  const remote=(role,h)=>get('/api/'+req,h,'POST',role,input.toString('base64'));
  a.equal((await remote('readonly',headers)).status,403);
  a.equal((await remote('full',{})).status,403);
  const relay=await remote('full',headers);
  a.equal(relay.status,200);
  a.equal(relay.headers['x-output-format'],'jpg');
  a(bytes.equals(relay.body));
  console.log('PASS installed Filee PNG to JPG, identical local and relay bytes, invalid destinations and permissions');
};
