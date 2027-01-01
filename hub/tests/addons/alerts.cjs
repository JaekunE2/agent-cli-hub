'use strict';
const a=require('node:assert/strict');
module.exports=async(p,mock)=>{
  const alerts=await p.evaluate(()=>{
    const prior=state.attention, saved=HUB_ADDONS.getState().chbook;
    const active={url:location.origin+'/mock-board',displayName:'QA'};
    const collect=()=>{
      const list=attentionItems().attention;
      const inbox=key=>document.querySelectorAll('[data-ib-key^="attention:'+key+':"]').length;
      return [list.filter(x=>x.kind==='chbook').length,inbox('chbook'),inbox('hub-issue'),
        HubSidebarApps.listAllItems().filter(x=>x.key==='chbook').length];
    };
    state.attention=['chbook','hub-issue'].map(kind=>({id:'inbox',title:kind,kind}));
    HUB_OPS.openEventInbox();
    try{
      const snapshots=[collect()];
      for(const cfg of [active,active,saved,active,saved]){
        HUB_ADDONS.setChbook(cfg);
        snapshots.push(collect());
      }
      return snapshots;
    }finally{state.attention=prior;HUB_OPS.openEventInbox();HUB_OPS.syncInboxBadge()}
  });
  const off=[0,0,1,0],on=[1,1,1,1];
  a.deepEqual(alerts,[off,on,on,off,on,off]);
  const calls=()=>mock.calls.filter(c=>c==='chbook/activity').length;
  const before=calls();
  const poll=await p.evaluate(async()=>{
    const saved=HUB_ADDONS.getState().chbook;
    const set=window.setInterval,clear=window.clearInterval,seen=new Set();
    window.setInterval=(fn,ms,...rest)=>{
      const id=set(fn,ms,...rest);
      if(ms===60000)seen.add(id);
      return id;
    };
    window.clearInterval=id=>{seen.delete(id);clear(id)};
    try{
      await openCHBookActivity();
      const off=seen.size;
      HUB_ADDONS.setChbook({displayName:'QA',url:location.origin+'/mock-board'});
      await openCHBookActivity();
      const on=seen.size;
      HUB_ADDONS.setChbook(saved);
      return [off,on,seen.size,document.querySelectorAll('.chbook-options').length];
    }finally{window.setInterval=set;window.clearInterval=clear}
  });
  a.deepEqual(poll,[0,1,0,0]);
  a.equal(calls(),before+1);
};
