'use strict';
const { createHash } = require('node:crypto');
const { terminalReceipts } = require('./terminal-receipts');

// Fingerprint nested folders and remote settings, without writing their contents to the receipt.
function signature(input) {
  const json=JSON.stringify(input,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
  return createHash('sha256').update(json).digest('hex');
}

module.exports=function launches(hub) {
  const once=terminalReceipts(hub.baseDir,true);
  return async function launch(input,start,local,poll=false) {
    if(input.admin)
      return [400,{error:'이 실행 방식에서는 생성 기록을 사용할 수 없습니다.'}];
    const stamp=signature({local:!!local,input});
    const body={deliveryId:input.launchId,stamp};
    const find=()=>[...hub.terms.values()].find(t=>t.meta?.launchStamp===stamp);
    const [status,data]=await once(body,start && !find()?async()=>{
      const [code,out]=await start(stamp);
      if(code!==200 || !out?.id)return [code,out];
      const context=out.recovered && out.submittedText?.match(/[\\/](branch-[\w-]+\.md)"/)?.[1];
      return [code,{...out,ok:true,...(context && {context})}];
    }:null,'',poll && !start);
    if(!data.replayed && !['DELIVERY_UNKNOWN','DELIVERY_MISSING'].includes(data.code))return [status,data];
    // A live PTY alone does not prove that Codex received the recovery prompt.
    if(!data.replayed && (input.recoverMissingSource || input.recoverFollowUp))return [status,data];
    const term=data.replayed ? hub.terms.get(String(data.id)) : find();
    if(!term && hub.getPtyHostPid && !hub.getPtyHostPid())return [503,{code:'PTY_RECONNECTING'}];
    if(!term && !data.replayed)return [status,data];
    if(!term || term.exited!==null || data.replayed && (term.startedAt!==data.startedAt ||
      !data.existing && term.meta?.launchStamp!==stamp))
      return [409,{code:'TERMINAL_CHANGED',error:'기존 터미널이 닫혔거나 변경되었습니다. 세션 목록을 확인하세요.'}];
    await hub.workspaceExecution?.guardTerm(term);
    const folders=local && await hub.workspaceExecution?.describe(term);
    const submittedText=data.recovered && /^branch-[\w-]+\.md$/.test(data.context)
      ? require('./conversation-branches').branchInstruction(
          require('node:path').join(hub.baseDir,'data','project-prompts',data.context),input.recoverFollowUp)
      : undefined;
    return [200,{...hub.termInfo(term),ok:true,replayed:true,existing:true,
      ...(data.isolatedBranch && {isolatedBranch:data.isolatedBranch}),
      ...(data.recovered && {recovered:true,submittedText}),...(folders && {folders})}];
  };
};
