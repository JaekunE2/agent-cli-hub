'use strict';
const fs=require('node:fs');
const path=require('node:path');
const filee=require('./filee');
const root=path.join(process.env.LOCALAPPDATA||__dirname,'AgentCliHub/Converters/47c7a5e3-24202e24');
let busy=false;
module.exports=async function kit(req,res,url,send,relay=false){
  const get=req.method==='GET';
  const op=url.searchParams.get('op');
  const local=!relay&&/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host||'')&&
    ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&!req.headers['x-forwarded-for'];
  const has=name=>fs.existsSync(path.join(root,name));
  try{
    if(get&&op==='status'){
      const fileeReady=has('engine/filee-cli.exe');
      const jellyReady=has('jelly/out/index.html');
      return send(res,200,{filee:fileeReady,jelly:local&&jellyReady,localOnly:!local&&jellyReady});
    }
    if(get&&op==='jelly'&&local&&has('jelly/out/index.html')){
      const origin=await require('./jelly')(root,req.socket.localPort);
      return send(res,200,{origin});
    }
    const ext=url.searchParams.get('ext')||'';
    if(!/^[a-z0-9_+-]{1,20}(?:\.[a-z0-9_+-]{1,10})?$/.test(ext))return send(res,400,{error:'확장자를 확인하세요.'});
    const {formats}=await filee.formats(root,'');
    const input=formats.find(f=>f.extensions.includes(ext));
    if(!input)return send(res,400,{error:'지원하지 않는 입력 형식입니다.'});
    if(get&&op==='targets'){
      const {targets,needsEngines}=await filee.formats(root,input.id);
      return send(res,200,{targets,needsEngines});
    }
    if(req.method!=='POST'||op!=='run'||req.headers['x-hub-convert']!=='1')return send(res,403,{});
    if(busy)return send(res,409,{error:'다른 변환이 진행 중입니다.'});
    busy=true;
    try{
      const result=await filee.convert(root,req,ext,url.searchParams.get('to'));
      res.writeHead(200,{'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff',
        'Content-Disposition':'attachment','Cache-Control':'no-store','X-Output-Format':result.ext});
      res.end(result.bytes);
    }finally{busy=false}
  }catch{
    send(res,422,{error:'Filee 변환 실패 · 파일 형식과 용량, 필요한 엔진을 확인하세요.'});
  }
};
