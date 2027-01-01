'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act})=>{
  let valid=false,added=false;
  await p.route('**/api/apps-store/inspect',r=>r.fulfill({json:{valid,checks:[{label:'패키지',pass:valid}]}}));
  await p.route('**/api/apps-store/source',r=>{
    added=true;return r.fulfill({json:{ok:true}});
  });
  await act('[data-ast-tab=register]');
  await p.fill('#astRepo','test/invalid');
  await act('#astReg button');
  await p.locator('#astAddHere:disabled').waitFor();
  valid=true;
  await p.fill('#astRepo','test/demo');
  await p.press('#astRepo','Enter');
  await act('#astAddHere:enabled');
  a.equal(added,true);
  const demo={id:'demo',name:'샘플',type:'url',storeSource:{key:'demo0',repo:'test/demo',version:'1.0'},
    actions:[{id:'start'},{id:'stop'}]};
  let apps=[demo],policy='ask';
  const actions=[];
  await p.route('**/api/apps',r=>r.fulfill({json:{apps}}));
  await p.route('**/api/apps/demo**',r=>{
    const req=r.request();
    if(req.method()==='DELETE')apps=[];
    if(req.method()==='POST')actions.push(req.postDataJSON().actionId);
    return r.fulfill({json:{ok:true,state:'inactive'}});
  });
  await p.route('**/api/apps-store/updates**',r=>{
    if(r.request().url().endsWith('/policy'))policy=r.request().postDataJSON().policy;
    return r.fulfill({json:{apps:[{id:'demo',policy}]}});
  });
  await act('[data-ast-tab=mine]');
  await act('[data-m=check]');
  await p.locator('[data-m=check]:enabled').waitFor();
  for(const mode of ['off','auto','ask']){
    await p.selectOption('[data-policy=demo]',mode);
    await p.locator('[data-policy=demo] option[value='+mode+']:checked').waitFor({state:'attached'});
    a.equal(policy,mode);
  }
  for(const id of ['start','stop'])await act('[data-m='+id+']');
  await act('[data-m=remove]');
  await act('.hub-confirm [value=cancel]');
  a.equal(apps.length,1);
  await act('[data-m=remove]');
  await act('.hub-confirm [value=ok]');
  await act('[data-m=browse]');
  a.deepEqual(actions,['start','stop']);
  a.equal(apps.length,0);
  await act('#astBack');
};
