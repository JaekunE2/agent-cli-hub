'use strict';

// Choose once before spawning. Never switch the desktop login or resubmit a run.
module.exports=function scheduleAccount(hub,resolve) {
  return async (target,{validating=false}={})=>{
    const {cli,accountId,fallbackAccountId:backup}=target;
    if (!backup) return resolve(target);
    const unavailable=()=>Object.assign(Error('예약에 지정된 계정과 잔여 한도를 확인하세요.'),{code:'ACCOUNT_UNAVAILABLE'});
    if(target.termId || target.sessionId || target.appId || !['codex','claude'].includes(cli)
        || backup==='default' || accountId===backup) throw unavailable();
    const registered=hub.projectAccounts.list(cli);
    if(!registered.some(a=>a.id===backup)) {
      if(validating) throw unavailable();
      return resolve(target);
    }
    const primary=cli==='codex' && accountId==='default'?'auto-codex':accountId;
    if(primary===backup) throw unavailable();
    if(validating) return resolve(target);
    const usage=await Promise.resolve().then(()=>cli==='codex'
      ? hub.codexCandidates(primary) : hub.switchCandidates(primary)).catch(()=>null);
    const snapshot=usage?.usageAvailable && !usage.stale ? usage.candidates : [];
    const first=snapshot.find(a=>a.id===primary);
    const second=snapshot.find(a=>a.id===backup);
    const spent=a=>a && (a.fiveH>=100 || a.weekly>=100);
    if(!spent(first)) return resolve(target);
    if(!second?.usable || spent(second) || second.sameAccount || second.creditOnly) throw unavailable();
    const result=await resolve({...target,accountId:backup});
    if(result.accountId!==backup || result.termId || result.sessionId) throw unavailable();
    return {...result,usedFallback:true};
  };
};
