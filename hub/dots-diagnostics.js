'use strict';
const relay=require('./dots-relay-proxy');

function lastSaved(hub) {
  const path=require('node:path');
  const fs=require('node:fs');
  try {
    const app=hub.appsMod().loadStore().apps.find(a=>a.id==='dots-relay');
    if(!app?.cwd || app.env?.DOTS_RELAY_ROOT || path.relative(path.resolve(__dirname,'../apps/dots-relay'),app.cwd))return;
    const file=require('../apps/dots-relay/runtime').stateFile;
    const stat=fs.lstatSync(file);
    if(!stat.isFile() || stat.size>2*1024*1024)return;
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(data.version!==2)return;
    const states=Object.values(data.threads||{}).map(t=>t.state);
    return {at:stat.mtimeMs,paused:data.paused===true,stopped:states.filter(s=>/^paused_/.test(s)).length,
      uncertain:states.filter(s=>s==='paused_delivery').length};
  } catch {return;}
}

// Run the same reads the relay needs without starting it or exposing task content.
module.exports=async function diagnose(hub,fetcher=fetch) {
  const readPickle=async()=>{
    const res=await fetcher('http://127.0.0.1:'+hub.port+'/api/plugins/pickle',{
      headers:{'x-token':hub.token},signal:AbortSignal.timeout(5000),redirect:'error'
    });
    if(!res.ok) return '조회 실패 (HTTP '+res.status+')';
    const data=await res.json();
    if(!Array.isArray(data.items)) return '작업 목록 응답 오류';
    return '작업 '+data.items.length+'건 조회'+(data.listening===false?' · 외부 수신 꺼짐':'');
  };
  const [dots,pickle,status]=await Promise.all([
    hub.dots.getMessages({limit:12,fresh:true}).catch(()=>null),
    readPickle().catch(()=>'Hub 연결 실패'),
    relay(hub,'/status','GET',{},fetcher).catch(()=>null)
  ]);
  const issue=!status ? '앱 등록 및 포트 확인 필요' : status.offline ? '꺼짐' : status.paused ? '일시정지'
    : status.connection?.error ? '최근 동기화 실패' : !status.connection?.at ? '동기화 대기'
    : Date.now()-status.connection.at>90000 ? '동기화 지연' : '동기화 중';
  return {
    dots:dots?.ok && Array.isArray(dots.messages) ? '메시지 '+dots.messages.length+'건 조회' : '조회 실패 · 기본 계정 로그인과 Dot 확인',
    ...(status?.offline && {lastSaved:lastSaved(hub)}),
    pickle, relay:issue, paused:status?.threads?.filter(t=>t.paused).length||0,
    userPaused:status?.threads?.filter(t=>t.state==='paused_user').length||0,
    uncertain:status?.threads?.filter(t=>t.state==='paused_delivery').length||0
  };
};
