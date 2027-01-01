'use strict';
const assert=require('node:assert/strict');
module.exports=async function retry(browser,app,data,sessionId,mode){
  const mobile=['cancel','receipt'].includes(mode), writes=[], checks=[], errors=[];
  const p=await browser.newPage({viewport:{width:mobile?390:1280,height:820},isMobile:mobile,hasTouch:mobile});
  try{
    p.setDefaultTimeout(8500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
    const term={id:'2',startedAt:1000,agent:'codex',status:'busy',exited:null,sessionId};
    const features=mode==='relock'?{}:{deliveryReceipts:true,deliveryLookup:true};
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[term],features}}));
    await p.route('**/api/term/send',r=>{
      writes.push(r.request().postDataJSON());
      const delivery=['echo','relock'].includes(mode)?'unconfirmed':'not-sent';
      return r.fulfill({json:writes.length===1?{ok:false,delivery,error:'rejected'}:{ok:true}});
    });
    await p.route('**/api/term/delivery',r=>{
      checks.push(r.request().postDataJSON().deliveryId);
      return r.fulfill({json:mode==='receipt'?{ok:true}:{ok:false,code:'DELIVERY_MISSING'}});
    });
    await p.route('**/api/delegation/pipeline/cancel',r=>r.fulfill({json:{ok:true}}));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await require('./chat-plan-retry-actions.cjs')({p,data,mode,sessionId,mobile,writes,checks});
    const resent=['auto','cancel','relock'].includes(mode);
    assert.equal(writes.length,resent?2:1);
    assert.equal(Boolean(writes[0].deliveryId),mode!=='relock');
    assert.deepEqual(checks,['echo','relock'].includes(mode)?[]:[writes[0].deliveryId]);
    for(const [i,d] of writes.entries()){
      assert.equal(d.deliveryId,writes[0].deliveryId);
      assert.equal(d.resendIfMissing,i===1);
      assert.equal(d.clearDraft,false);
      assert.equal(d.waitForReady,true);
      assert.equal(d.expectedSessionId,sessionId);
      assert.equal(d.expectedStartedAt,1000);
      assert.equal(d.id,'2');
      assert.match(d.text,/Second/);
      assert.doesNotMatch(d.text,/First|초안/);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS plan retry',mode,p.viewportSize().width,writes.length,'writes');
  }finally{await p.context().close()}
};
