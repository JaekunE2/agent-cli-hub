'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  const edges=p.locator('.pj-edges > path'),cards=p.locator('.pj-task');
  const ready=()=>p.locator('.pj-edges > path[d^="M"]').first().waitFor({state:'attached'});
  await ready();
  a.equal(await edges.count(),2);
  a.equal(await cards.count(),3);
  await p.evaluate(()=>{
    const ids=[...document.querySelectorAll('.flow-node')].map(el=>el.dataset.task);
    const key=flowPosKey(projectFlowKey({id:state.sel.id,scope:{number:state.sel.version}}));
    localStorage.setItem(key,JSON.stringify(Object.fromEntries(ids.map(id=>[id,{x:35,y:35}]))));
  });
  await p.reload({waitUntil:'domcontentloaded'});
  await ready();
  a.equal(await edges.count(),2);
  a.ok(await p.locator('.flow-node').evaluateAll(nodes=>{
    const boxes=nodes.map(n=>n.getBoundingClientRect());
    return boxes.length===3&&boxes.every((a,i)=>boxes.slice(i+1).every(b=>
      a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));
  }));
  await p.evaluate(()=>openProject(state.sel.id,'design'));
  await p.locator('.pj-objective').getByText('Design, implement and verify the change',{exact:true}).waitFor();
  a.equal(await p.locator('[data-plan-task]').count(),3);
  await p.evaluate(()=>openProject(state.sel.id,'board'));
  await cards.first().waitFor();
  a.equal(await cards.count(),3);
  a.ok(await p.locator('#view').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
};
