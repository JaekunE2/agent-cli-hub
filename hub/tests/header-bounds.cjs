'use strict';
module.exports=()=>{
  const selectors='.side-hd > button, .mtop > button, #bar button, #bar [role=tab], #bar a, #btnSideReopen, #bar .session-title-parts';
  const id=el=>el.id||el.className||el.getAttribute('title')||el.tagName;
  const bad=[],seen=[];
  for(const el of document.querySelectorAll(selectors)){
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height||r.right<=0||r.left>=innerWidth||getComputedStyle(el).visibility==='hidden')continue;
    if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5)bad.push(['offscreen',id(el)]);
    for(const [node,b] of seen){
      if(node.contains(el)||el.contains(node))continue;
      const x=Math.min(r.right,b.right)-Math.max(r.left,b.left);
      const y=Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top);
      if(x>1&&y>1)bad.push([id(el),id(node),Math.round(x),Math.round(y)]);
    }
    seen.push([el,r]);
  }
  if(seen.length<2)bad.push('missing controls');
  if(document.querySelectorAll('#bar .bar-tab-seg').length>1)bad.push('duplicate tabs');
  if(document.documentElement.scrollWidth>document.documentElement.clientWidth)bad.push('page overflow');
  return bad;
};
