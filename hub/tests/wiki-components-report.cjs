'use strict';
const a=require('node:assert/strict');
module.exports=(rows,faults)=>{
  const issues=new Map(),contrast=new Map();
  for(const r of rows){
    const {id,stage,theme,count,heights,over,blocked,clipped,outer,unnamed,small,minH}=r;
    if(theme==='light')console.log(id,stage,count,'heights',heights.join('/'),'minH',minH);
    const issue={over,blocked:[...new Set(blocked)],clipped,outer,unnamed,small};
    if(over.length||blocked.length||clipped.length||outer||unnamed.length||small.length){
      const key=JSON.stringify(issue);
      if(!issues.has(key))issues.set(key,new Set());
      issues.get(key).add(id+'-'+stage);
    }
    for(const [label,v] of Object.entries(r.contrast)){
      const key=theme+' '+label;
      contrast.set(key,Math.min(v,contrast.get(key)||Infinity));
    }
  }
  for(const [issue,cases] of issues)console.log('Geometry',issue,[...cases].join(' '));
  for(const [name,value] of contrast)if(value<4.5)faults.push('Contrast '+name+' '+value);
  console.log('Sampled text contrast',contrast.size,'minimum',Math.min(...contrast.values()));
  console.log('Audit states',rows.length,'failures',faults.length,JSON.stringify(faults.filter(f=>!f.endsWith('geometry'))));
  a.equal(new Set(rows.map(row=>row.scope)).size,2*2*6*5);
  a.ok(rows.every(row=>Object.keys(row.contrast).length));
  a.equal(faults.length,0);
};
