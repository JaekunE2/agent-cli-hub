'use strict';
const {runTailscale,loopbackProxy}=require('./tailnet-access');

module.exports=async function changeHttps(previous,port,local,save,run=runTailscale){
  if(!Number.isInteger(port)||port!==0&&(port<1024||port>65535))throw Error('비공개 HTTPS 포트를 확인하세요.');
  const read=async()=>JSON.parse(await run(['serve','status','--json'])||'{}');
  const routes=(cfg,p)=>Object.keys(cfg.Web||{}).filter(k=>k.endsWith(':'+p));
  function own(cfg,p){
    const keys=routes(cfg,p),key=keys[0],handlers=cfg.Web?.[key]?.Handlers;
    return keys.length===1&&!cfg.AllowFunnel?.[key]&&Object.keys(handlers||{}).length===1&&loopbackProxy(handlers['/'],local);
  }
  const off=p=>run(['serve','--https='+p,'off']);
  const on=p=>run(['serve','--bg','--https='+p,'http://127.0.0.1:'+local]);
  const initial=await read();
  if(port===previous&&(!port||own(initial,port)))return;
  const remove=previous&&previous!==port&&own(initial,previous);
  if(previous&&routes(initial,previous).length&&!own(initial,previous))throw Error('기존 포트가 공유 중이어서 변경할 수 없습니다.');
  const add=port&&!own(initial,port);
  if(add&&(initial.TCP?.[port]||routes(initial,port).length||Object.keys(initial.AllowFunnel||{}).some(k=>k.endsWith(':'+port))))
    throw Error('다른 서비스에서 사용 중인 포트입니다.');
  let removed=false;
  try{
    if(add){
      await on(port);
      if(!own(await read(),port))throw Error();
    }
    if(remove){
      if(!own(await read(),previous))throw Error();
      await off(previous);
      removed=true;
      if(routes(await read(),previous).length)throw Error();
    }
    save(port);
  }catch(error){
    if(removed){
      const cfg=await read();
      if(!cfg.TCP?.[previous]&&!routes(cfg,previous).length)await on(previous);
    }
    if(add&&own(await read(),port))await off(port);
    if(require('./tailnet-access').serveSetup(error))throw Error('현재 네트워크에서 Tailscale Serve를 활성화한 뒤 HTTPS를 다시 적용하세요.');
    throw Error('비공개 HTTPS 적용 실패. Tailscale 상태를 확인하세요.');
  }
};
