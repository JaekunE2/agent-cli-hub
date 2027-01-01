'use strict';
const a=require('node:assert/strict');
module.exports=async (p,en,act,key,sent)=>{
  const buttons=p.locator('[data-quick-approve]');
  const feedback=p.locator('.drw-body > [role=status].ums');
  const select='[data-quick-key="'+key+'"]';
  // Invalidate after the drawer paints but before the key is sent.
  const expired=await p.evaluate(selector=>{
    const term=state.terms[0], until=term.quickApprovalExpiresAt;
    term.quickApprovalExpiresAt=Date.now()-1;
    document.querySelector(selector).click();
    const reason=document.querySelector('.drw-body .attention-reason').textContent;
    const count=document.querySelectorAll('[data-quick-approve]').length;
    term.quickApprovalExpiresAt=until;
    return {reason,count};
  },select);
  a.equal(expired.count,0);
  a.match(expired.reason,en?/Expired/:/기한 만료/);
  await feedback.filter({hasText:en?'changed or expired':'변경되거나 만료'}).waitFor();
  await p.evaluate(()=>{state.terms[0].attentionSince-=60000;renderSide()});
  await buttons.first().waitFor();
  a.equal(sent.length,0);

  // Fail a single POST locally. The next explicit action must be the only retry.
  await p.evaluate(()=>{
    const original=window.fetch;
    window.fetch=function(url,init){
      if(url==='/api/term/send'&&init?.method==='POST'){
        window.fetch=original;
        window.rejectedApproval=JSON.parse(init.body);
        return Promise.resolve(Response.json({error:'validation rejected'},{status:422}));
      }
      return original.call(this,url,init);
    };
  });
  await act(select);
  await feedback.filter({hasText:'validation rejected'}).waitFor();
  a.deepEqual(await p.evaluate(()=>window.rejectedApproval),{
    id:'19',keys:[key],expectedStartedAt:19,expectedSessionId:'fixture',expectedApprovalId:'only'});
  a.equal(await buttons.count(),2);
  a.deepEqual(await buttons.evaluateAll(all=>all.map(b=>b.disabled)),[false,false]);
  a.equal(sent.length,0);
};
