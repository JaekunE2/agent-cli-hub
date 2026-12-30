'use strict';
module.exports=function session(call,require,error){
  const account=(hub,resolve)=>async(target,{validating=false}={})=>{
    const {cli,accountId,fallbackAccountId:backup}=target;
    const b={cli,accountId,backup,validating,bound:!!(target.termId||target.sessionId||target.appId)};
    const decide=()=>{
      const choice=call('account',b);
      if(choice==='reject')throw error('ACCOUNT_UNAVAILABLE','예약에 지정된 계정과 잔여 한도를 확인하세요.');
      return choice;
    };
    if(decide()==='primary')return resolve(target);
    b.registered=hub.projectAccounts.list(cli).some(a=>a.id===backup);
    const action=decide();
    if(action==='primary')return resolve(target);
    b.usage=null;
    try{
      const u=await (cli==='codex'?hub.codexCandidates(action.read):hub.switchCandidates(action.read));
      b.usage={usageAvailable:u.usageAvailable,stale:!!u.stale,candidates:u.candidates?.map(
        ({id,fiveH,weekly,usable,sameAccount,creditOnly})=>({id,fiveH,weekly,usable,sameAccount,creditOnly}))};
    }catch{}
    if(decide()!=='fallback')return resolve(target);
    const result=await resolve({...target,accountId:backup});
    b.resolved={accountId:result.accountId,termId:result.termId,sessionId:result.sessionId};
    decide();
    return {...result,usedFallback:true};
  };
  async function submit(api,body,entry,deadline,recorded){
    for(let attempt=0;;attempt++){
      const b={attempt};
      const step=()=>call('delivery',{...b,left:deadline-Date.now(),cancel:!!entry.cancelRequested});
      const send=step();
      if(typeof send==='string')throw error(send,send==='REPLACED'?'Cancelled':'Schedule run timed out');
      try{await api(send.path,body,send.timeout);return}
      catch(e){
        Object.assign(b,{failed:true,delivery:e.delivery,status:e.status,code:e.code});
        if(step()==='fail')throw e;
        b.recorded=recorded();
        const check=step();
        if(check==='done')return;
        try{b.ok=(await api(check.path,body,check.timeout)).ok}
        catch(err){b.checkCode=err.code}
        b.checked=true;
        b.recorded=b.ok||recorded();
        const next=step();
        if(next==='done')return;
        if(next!=='retry')throw e;
      }
    }
  }
  return {account,submit};
};
