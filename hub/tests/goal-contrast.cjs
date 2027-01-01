'use strict';
module.exports=bar=>{
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  function lum(){
    const rgb=ctx.getImageData(0,0,1,1).data;
    const [r,g,b]=Array.from(rgb).map(x=>x<11?x/3294.6:((x/255+.055)/1.055)**2.4);
    return r*.2126+g*.7152+b*.0722;
  }
  const draw=c=>{ctx.fillStyle=c;ctx.fillRect(0,0,1,1)};
  let min=21,seen=0,overflow=Math.max(0,document.documentElement.scrollWidth-innerWidth,bar.scrollWidth-bar.clientWidth);
  const fail=[];
  for(const el of bar.querySelectorAll('.goal-badge-txt,summary,button,input,[data-goal-local],[data-goal-confirm] strong,[data-goal-confirm] span')){
    const box=el.getBoundingClientRect();
    if(!box.width||!box.height)continue;
    seen++;
    overflow=Math.max(overflow,Math.ceil(box.right)-innerWidth,-Math.floor(box.left));
    ctx.clearRect(0,0,1,1);
    const layers=[];
    for(let node=el;node;node=node.parentElement)layers.unshift(getComputedStyle(node).backgroundColor);
    layers.forEach(draw);
    const bg=lum();
    draw(getComputedStyle(el).color);
    const fg=lum(),ratio=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
    if(ratio<4.5)fail.push([el.className,ratio.toFixed(2)]);
    min=Math.min(min,ratio);
  }
  if(seen<4)throw Error('Goal controls not visible');
  return {min:Math.floor(min*100)/100,overflow,fail};
};
