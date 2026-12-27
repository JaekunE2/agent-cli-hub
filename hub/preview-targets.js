'use strict';

async function pick(page, target) {
  const selector=await page.evaluate(({x,y,parentOf})=>{
    const parts=[];
    let node=parentOf ? document.querySelector(parentOf)?.parentElement : document.elementFromPoint(x,y);
    while(node && node!==document.documentElement){
      const name=node.localName;
      for(const attr of ['data-testid','id']){
        const value=node.getAttribute(attr);
        if(!/^[a-zA-Z_][\w.-]{0,79}$/.test(value||''))continue;
        const anchor=name+'['+attr+'="'+value+'"]';
        if(document.querySelectorAll(anchor).length===1)return [anchor,...parts].join(' > ');
      }
      parts.unshift(name+':nth-child('+(Array.from(node.parentElement.children).indexOf(node)+1)+')');
      node=node.parentElement;
    }
    return parts.join(' > ');
  },target);
  if(typeof selector!=='string'||!selector||selector.length>1600||
    !selector.split(' > ').every(part=>/^[a-z][\w-]*(?::nth-child\(\d+\)|\[(?:data-testid|id)="[a-zA-Z_][\w.-]{0,79}"\])$/.test(part)))
    throw Error('이 요소는 편집할 수 없습니다.');
  return selector;
}

async function details(page,selectors) {
  if(!selectors.length)return [];
  return page.evaluate(paths=>paths.map(path=>{
    const node=document.querySelector(path);
    if(!node)return null;
    const {width,height}=node.getBoundingClientRect();
    const parts=[];
    for(let n=node;n && n!==document.documentElement && parts.length<5;n=n.parentElement){
      const token=[n.id,...Array.from(n.classList).slice(0,2)].find(v=>/^[a-zA-Z_][\w-]{0,39}$/.test(v));
      parts.unshift(n.localName+(token?(token===n.id?'#':'.')+token:''));
    }
    return {label:parts.join(' › ').slice(-200),width:Math.round(width),height:Math.round(height),
      parent:node.parentElement!==document.documentElement};
  }),selectors);
}
module.exports={pick,details};
