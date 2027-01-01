'use strict';
// Contrast sampled from composited CSS colors. Background images are excluded.
module.exports=selectors=>{
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  function luminance(){
    const [r,g,b]=ctx.getImageData(0,0,1,1).data.slice(0,3);
    const lin=n=>n<=10?n/3294.6:((n/255+0.055)/1.055)**2.4;
    return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);
  }
  function paint(css){ctx.fillStyle=css;ctx.fillRect(0,0,1,1)}
  const values={};
  for(const selector of selectors){
    const el=[...document.querySelectorAll(selector)].find(n=>n.getClientRects().length&&!n.disabled);
    if(!el)continue;
    const stack=[];
    for(let n=el;n;n=n.parentElement){
      stack.unshift(getComputedStyle(n).backgroundColor);
    }
    ctx.clearRect(0,0,1,1);
    paint(getComputedStyle(document.documentElement).getPropertyValue('--bg'));
    stack.forEach(paint);
    const base=luminance();
    paint(getComputedStyle(el).color);
    const fg=luminance();
    values[selector]=+((Math.max(fg,base)+0.05)/(Math.min(fg,base)+0.05)).toFixed(2);
  }
  return values;
};
