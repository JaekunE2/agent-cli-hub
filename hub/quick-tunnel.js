'use strict';
const {randomInt}=require('node:crypto');
const path=require('node:path');
const {gateway}=require('./quick-gate');

module.exports=function(hub,spawn=require('node:child_process').spawn,probe){
  let active,issue='';
  function stop(reason=''){
    const s=active;
    if(!s)return;
    active=null;
    issue=reason;
    s.url=s.code='';
    clearTimeout(s.starting);
    clearTimeout(s.timer);
    s.cancelCheck?.();
    s.gate.close();
    for(const socket of s.sockets)socket.destroy();
    if(s.child?.pid&&s.child.exitCode===null&&!s.child.signalCode)s.child.kill();
    process.off('exit',s.cleanup);
  }
  function start(minutes){
    if(active||![0,10,30,60].includes(minutes))throw Error('시작 상태와 시간을 확인하세요.');
    issue='';
    const s=active={minutes,code:String(randomInt(10000000,100000000)),sockets:new Set(),cleanup:()=>stop()};
    process.once('exit',s.cleanup);
    let attempts=0;
    const fail=err=>{
      if(active!==s)return;
      stop(err?.code==='ENOENT'?'cloudflared 설치가 필요합니다.':'Cloudflare 연결이 종료되었습니다. 네트워크와 터널 설정을 확인하세요.');
    };
    const gate=s.gate=gateway(s,hub,reason=>active===s&&stop(reason));
    gate.on('error',fail);
    gate.listen(0,'127.0.0.1',connect);
    function connect(){
      if(active!==s)return gate.close();
      s.retryAt=null;
      s.starting=setTimeout(()=>active===s&&stop('Cloudflare 연결 확인 시간이 초과되었습니다.'),45000);
      const exe=process.platform==='win32'?'cloudflared.exe':'cloudflared';
      const local=path.join(require('node:os').homedir(),'.agent-cli-hub','bin',exe);
      const origin='http://127.0.0.1:'+gate.address().port;
      try{
        const child=s.child=spawn(require('node:fs').existsSync(local)?local:exe,
          ['tunnel','--no-autoupdate','--url',origin],{windowsHide:true,stdio:['ignore','ignore','pipe']});
        let log='';
        child.once('error',fail).once('close',()=>{
          if(active!==s||s.child!==child)return;
          if(s.url||!/(?:status|HTTP)\s*429\b|Too Many Requests/i.test(log))return fail();
          clearTimeout(s.starting);
          if(attempts>=3)return stop('Cloudflare 주소 발급 요청 제한(429)이 계속됩니다. 잠시 후 재연결하세요.');
          const delay=60000*2**attempts++;
          s.retryAt=Date.now()+delay;
          s.starting=setTimeout(connect,delay);
        });
        child.stderr.on('data',chunk=>{
          if(active!==s||s.url)return;
          log=(log+chunk).slice(-8192);
          const url=log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s)/)?.[0];
          if(!url||!log.includes('Registered tunnel connection'))return;
          clearTimeout(s.starting);
          log='';
          s.url=url;
          s.expires=null;
          require('./quick-check')(s,()=>{
            if(minutes){
              s.expires=Date.now()+minutes*60000;
              s.timer=setTimeout(()=>active===s&&stop('시간이 만료되었습니다.'),minutes*60000);
            }
          },stop,probe);
        });
      }catch(e){fail(e)}
    }
  }
  function status(){
    if(!active)return {state:'off',issue};
    const {url,code,expires,minutes}=active;
    if(active.checking)return {state:'starting',minutes,checking:active.checking};
    return url?{state:'ready',url,code,expires,minutes}:{state:'starting',minutes,retryAt:active.retryAt};
  }
  function reconnect(url){
    if(!url||active?.url!==url)throw Error('접속 주소가 변경되었습니다. 상태를 다시 확인하세요.');
    const {minutes}=active;
    stop();
    start(minutes);
  }
  return {status,start,stop,reconnect};
};
