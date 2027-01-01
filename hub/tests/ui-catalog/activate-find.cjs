'use strict';
const measure=require('./measure.cjs');
function matches(label,expected){
 if(label===expected)return true;
 if(expected.includes('(예시 경로)'))return label.startsWith(expected.split('(예시 경로)')[0]);
 const timed=s=>s.replace(/(?:방금|\d+분 전)$/,'분 전');
 return timed(label)===timed(expected);
}
module.exports=async(f,row)=>{
 for(const wait of [120,280,500]){
  await new Promise(resolve=>setTimeout(resolve,wait));
  await f.evaluate(()=>{
   const els=window.testTargets=[];
   window.catalogTarget=e=>els.push(e)-1;
  });
  const list=await f.evaluate(measure,true);
  const options=list.filter(r=>r.key===row.key&&r.state===row.state&&r.group===row.kind&&matches(r.label,row.label));
  if(!options[row.nth-1])continue;
  const index=options[row.nth-1].target;
  const el=await f.evaluateHandle(i=>window.testTargets[i],index);
  if(await el.evaluate(e=>e.isConnected))return el.asElement();
  await el.dispose();
 }
};
