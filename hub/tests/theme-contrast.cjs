'use strict';
// Sample text-free screenshot pixels so that gradients and translucent layers count.
module.exports=async bytes=>{
  const img=new Image();
  img.src='data:image/png;base64,'+bytes;
  await img.decode();
  const canvas=document.createElement('canvas');
  canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0);
  function lum(x,y){
    const [r,g,b]=Array.from(ctx.getImageData(x,y,1,1).data,
      n=>n<11?n/3294.6:((n/255+.055)/1.055)**2.4);
    return r*.2126+g*.7152+b*.0722;
  }
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let n,min=21,count=0;
  const fail=[];
  while(n=walk.nextNode()){
    const el=n.parentElement;
    if(!n.data.trim()||el.closest('script,style,svg,[inert],:disabled,option'))continue;
    const css=getComputedStyle(el);
    if(css.visibility!=='visible'||el.matches('.ax-word[aria-hidden=true]')&&css.backgroundClip==='text')continue;
    const range=document.createRange();
    range.selectNodeContents(n);
    const box=range.getBoundingClientRect();
    const x=Math.floor(box.left+box.width/2), y=Math.floor(box.top+box.height/2);
    if(x<0||y<0||x>=innerWidth||y>=innerHeight||box.width<1||box.height<1)continue;
    const hit=document.elementFromPoint(x,y);
    if(!hit||!(hit===el||hit.contains(el)&&css.pointerEvents==='none'))continue;
    let alpha=1;
    for(let node=el;node;node=node.parentElement)alpha*=+getComputedStyle(node).opacity;
    if(!alpha)continue;
    const bg=lum(x,y);
    ctx.save();
    ctx.globalAlpha=alpha;ctx.fillStyle=css.webkitTextFillColor;
    ctx.fillRect(x,y,1,1);
    const fg=lum(x,y);
    ctx.restore();ctx.drawImage(img,x,y,1,1,x,y,1,1);
    const ratio=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
    const large=parseFloat(css.fontSize)>=(+css.fontWeight>=700?18.67:24);
    if(ratio<(large?3:4.5))fail.push([el.id||el.className||el.parentElement.className,css.color,alpha,+ratio.toFixed(2),x,y]);
    min=Math.min(min,ratio);count++;
  }
  return {count,min:+min.toFixed(2),fail,overflow:document.documentElement.scrollWidth-innerWidth};
};
