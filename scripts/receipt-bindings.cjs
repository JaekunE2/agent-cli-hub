'use strict';
function bind(src,begin,end,body){
  const a=src.indexOf(begin),b=src.indexOf(end,a+1);
  if(a<0||b<=a)throw Error('Unexpected receipt handler');
  return src.slice(0,a)+body+'\n'+src.slice(b);
}
exports.prefs=src=>bind(src,"if (p === '/api/term/unread'",'return false;',`
    if (req.method==='POST' && (p==='/api/term/seen'||p==='/api/term/unread')) {
      const input=await body(req),manual=p.endsWith('/unread');
      const rows=Array.isArray(input?.items)?input.items:[input];
      const ids=new Set(rows.map(row=>String(row?.id??'').trim()));
      const terms=[];
      for(const t of hub.terms.values()){
        const requested=ids.has(String(t.id));
        const item=requested?hub.termInfo(t):t;
        const sid=item?.sessionId||t.meta?.sessionId||t._subagentSessionId||
          ((requested||input?.all===true)&&parentSession(hub,t))||'';
        const entry={id:t.id,sessionId:sid,exited:t.exited};
        if(requested)for(const field of ['agent','status','startedAt','turnEndedAt','lastOutputAt',
          'lastInputAt','turnAborted','turnStoppedAt','startupBlock','needsInput'])entry[field]=item?.[field];
        terms.push(entry);
      }
      const old=Object.fromEntries(loadTermSeen());
      const core=require('../runtime/hub-native.node');
      const {status,next,event}=JSON.parse(core.updateReceipts(JSON.stringify({old,terms,body:input,now:Date.now()}),manual));
      if(status){
        send(res,status,{error:status===409?'완료 상태가 바뀌었습니다. 세션을 다시 확인하세요.':'확인할 세션 정보가 올바르지 않습니다.'});
        return true;
      }
      return commitRead(next&&new Map(Object.entries(next)),event,res,send);
    }
    `);
exports.overview=src=>bind(src,'const seenMap = loadTermSeen();','if (item.sessionId) {',`
      const compact=terms.map(t=>{
        const row={};
        for(const k of ['agent','id','sessionId','startedAt','status','lastInputAt','lastOutputAt',
          'turnEndedAt','needsInput','startupBlock','turnAborted','turnStoppedAt','exited'])row[k]=t[k];
        return row;
      });
      const states=JSON.parse(require('../runtime/hub-native.node').receiptState(JSON.stringify({
        old:Object.fromEntries(loadTermSeen()),terms:compact})));
      for(const [i,item] of terms.entries()){
        if(states[i].seenAt==null)continue;
        const {seenAt,manualUnread,unreadDone}=states[i];
        Object.assign(item,{seenAt,manualUnread,unreadDone});
        `);

