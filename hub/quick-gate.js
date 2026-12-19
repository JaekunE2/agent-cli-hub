'use strict';
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const guests=new WeakSet();
exports.isGuest=req=>guests.has(req);

exports.gateway=function(s,hub,stop){
  const cookie='__Host-hub='+randomBytes(32).toString('hex');
  let failures=0;
  function valid(req,ws=false){
    const {host,origin}=req.headers;
    if(!s.url||(s.expires!==null&&s.expires<=Date.now())||'https://'+host!==s.url)return false;
    if((ws||origin||!['GET','HEAD'].includes(req.method))&&origin!==s.url)return false;
    if(!/^\/(?![/\\])/.test(req.url))return false;
    const p=new URL(req.url,s.url).pathname;
    return ws?(p==='/ws/term'||p==='/ws/events'||p.startsWith('/local-proxy/')):!/^\/api\/(remote(?:\/|$)|events$)/.test(p);
  }
  function authorized(req){
    if(s.code||!req.headers.cookie?.split(/;\s*/).includes(cookie))return false;
    delete req.headers.cookie;
    guests.add(req);
    return true;
  }
  const gate=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    if(!valid(req))return res.writeHead(403).end();
    if(authorized(req))return hub.emit('request',req,res);
    const login=wrong=>{
      // Chromium sends Origin: null on form POST under no-referrer.
      res.setHeader('Referrer-Policy','same-origin');
      if(s.marker)res.setHeader('X-Hub-Gate',s.marker);
      res.writeHead(wrong?403:200,{'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"});
      res.end(require('./quick-login')(wrong,s.code));
    };
    if(req.url==='/'&&req.method==='GET')return login(false);
    if(req.url!=='/unlock'||req.method!=='POST'||!s.code||s.checking)return res.writeHead(403).end();
    let body='';
    try{
      for await(const part of req){
        body+=part;
        if(body.length>64)return res.writeHead(413).end();
      }
    }catch{return}
    if(!valid(req)||!s.code)return res.writeHead(403).end();
    if(body!=='code='+s.code){
      if(++failures>=5){
        s.code='';
        res.once('finish',()=>stop('인증 5회 실패로 종료했습니다.'));
        return res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8'}).end('인증 5회 실패로 종료했습니다.');
      }
      return login(true);
    }
    s.code='';
    res.writeHead(303,{Location:'/','Set-Cookie':cookie+'; Secure; HttpOnly; Path=/; SameSite=Strict'}).end();
  });
  gate.on('upgrade',(req,socket,head)=>{
    if(valid(req,true)&&authorized(req))hub.emit('upgrade',req,socket,head);
    else socket.destroy();
  });
  gate.on('connection',sock=>{
    // The loopback peer is cloudflared, never a local desktop client.
    Object.defineProperty(sock,'remoteAddress',{value:undefined});
    s.sockets.add(sock);
    sock.on('close',()=>s.sockets.delete(sock));
  });
  return gate;
};
