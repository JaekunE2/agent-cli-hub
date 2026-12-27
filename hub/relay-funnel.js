'use strict';
const {runTailscale,loopbackProxy}=require('./tailnet-access');
let changing=false;
function fail(publicMessage){throw Object.assign(new Error(publicMessage),{publicMessage})}
async function inspect(run,gateway){
  const state=JSON.parse(await run(['status','--json']));
  const dns=state.Self?.DNSName?.replace(/\.$/,'');
  if(state.BackendState!=='Running'||!dns||!/^[a-z0-9.-]+$/i.test(dns))fail('Tailscale 연결을 확인하세요.');
  const config=JSON.parse(await run(['funnel','status','--json'])||'{}');
  const key=dns+':443',routes=config.Web?.[key]?.Handlers;
  const active=config.AllowFunnel?.[key]===true&&loopbackProxy(routes?.['/'],7795);
  const occupied=[config.Web,config.AllowFunnel].some(o=>Object.keys(o||{}).some(k=>k.endsWith(':443')))||!!config.TCP?.[443];
  const shared=active&&Object.keys(routes).length>1;
  return {active,blocked:shared||(!active&&occupied),ready:gateway.active(),url:'https://'+dns+'/pickle'};
}
module.exports=async function funnel(gateway,action,run=runTailscale){
  if(action==='status')return inspect(run,gateway);
  if(!['on','off'].includes(action)||changing)fail('요청을 확인한 뒤 다시 시도하세요.');
  changing=true;
  try{
    const s=await inspect(run,gateway);
    if(s.blocked)fail('다른 서비스가 443 포트를 사용하고 있습니다.');
    const on=action==='on';
    if(on===s.active)return s;
    if(on?!await gateway.ensure():!s.ready)fail('Hub가 관리하는 게이트웨이를 확인할 수 없습니다.');
    await run(on?['funnel','--bg','--https=443','http://127.0.0.1:7795']:['funnel','--https=443','off']);
    const result=await inspect(run,gateway);
    if(result.active!==on)fail('적용 상태를 확인할 수 없습니다. 상태를 갱신하세요.');
    return result;
  }finally{changing=false}
};
