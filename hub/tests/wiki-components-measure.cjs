'use strict';
module.exports=({select,root,scope})=>{
  const host=document.querySelector(root),q=s=>[...host.querySelectorAll(s)];
  const shown=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
  const targets=q(select).filter(shown);
  const bounds=el=>el.getBoundingClientRect();
  const label=el=>el.getAttribute('aria-label')||el.title||
    el.getAttributeNames().find(n=>n.startsWith('data-'))||el.className||el.tagName;
  const cells=q('.drw-body,.wiki-layout,.wiki-page,.wk-editor,.wk-source,.wiki-controls,.wiki-tools,.wk-options,.wk-menu,.wk-items,.wiki-preview,article.md');
  const over=cells.filter(shown).filter(e=>e.scrollWidth>e.clientWidth+1)
    .map(e=>label(e)+'+'+(e.scrollWidth-e.clientWidth));
  const clipped=[],blocked=[],small=[],unnamed=[];
  const scrolls=new Map();
  for(const el of targets){
    for(let n=el.parentElement;n;n=n.parentElement){
      if(!scrolls.has(n))scrolls.set(n,[n.scrollTop,n.scrollLeft]);
    }
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    const {x,y,width:w,height:h}=bounds(el);
    if(el.matches('button,summary,input,select,a')){
      const hit=document.elementFromPoint(x+w/2,y+h/2);
      if(!el.contains(hit))blocked.push(label(el));
      if(Math.min(w,h)<24)small.push(label(el)+':'+Math.round(w)+'x'+Math.round(h));
      if(el.matches('button')&&!el.innerText.trim()&&!el.title&&!el.ariaLabel)unnamed.push(el.className);
    }
    if(x<-1||x+w>innerWidth+1||!w||!h)clipped.push(label(el));
  }
  for(const [el,[top,left]] of scrolls){el.scrollTop=top;el.scrollLeft=left}
  const size=s=>{const el=host.querySelector(s);return el&&shown(el)?Math.round(bounds(el).height):0};
  return {scope,count:targets.length,outer:document.documentElement.scrollWidth-innerWidth,
    over,clipped,blocked,small:[...new Set(small)],unnamed,
    heights:['.wiki-page','.wiki-controls','.wk-options','.wk-menu','.wk-items','.wiki-preview','article.md']
      .map(size),minH:targets.length?Math.round(Math.min(...targets.map(t=>bounds(t).height))):0};
};
module.exports.focus=i=>{
  const el=document.activeElement;
  if(!el.matches('.wiki-tools button:focus-visible')||el.parentNode.children[i]!==el)return 'tab order';
  const css=getComputedStyle(el),width=parseFloat(css.outlineWidth);
  if(!width||css.outlineStyle==='none')return 'no outline';
  const edge=width+parseFloat(css.outlineOffset),b=el.getBoundingClientRect();
  for(let n=el.parentElement;n;n=n.parentElement){
    const area=n.getBoundingClientRect(),s=getComputedStyle(n);
    if(s.overflowX!=='visible'&&Math.max(area.left-b.left,b.right-area.right)+edge>0.5)return 'x clipped';
    if(s.overflowY!=='visible'&&Math.max(area.top-b.top,b.bottom-area.bottom)+edge>0.5)return 'y clipped';
  }
  return '';
};
