'use strict';
function memoryGraph(host,items,label,open){
  const byGroup=new Map();
  for(const item of items){
    if(!byGroup.has(item.group))byGroup.set(item.group,new Map());
    const sessions=byGroup.get(item.group),id=item.session||item.id;
    if(!sessions.has(id))sessions.set(id,[]);
    sessions.get(id).push(item);
  }
  const graph=document.createElement('div');
  graph.style.cssText='position:relative;margin-block:var(--sp-2);height:'+items.length*52+'px';
  const nodes=new Map(), edges=[];
  let y=0;
  function node(x,y,w,name,action,title=name){
    const b=document.createElement(action?'button':'span');
    b.style.cssText='position:absolute;transform:translateY(-50%);text-overflow:ellipsis;white-space:nowrap;overflow:hidden;text-align:center;background:var(--panel);border:1px solid var(--accent);border-radius:1em;padding:4px;font-size:12px';
    Object.assign(b.style,{left:x+'%',top:y+'px',width:w+'%'});
    b.textContent=name;
    b.title=title;
    if(action)b.onclick=action;
    graph.append(b);
  }
  function edge(x,a,z,b,ref=false){
    edges.push(`<path d="M${x} ${a} C${ref?101:(x+z)/2} ${a},${ref?101:(x+z)/2} ${b},${z} ${b}" ${ref?'stroke-dasharray="4 3"':''} vector-effect="non-scaling-stroke"/>`);
  }
  for(const [group,sessions] of byGroup){
    const center=y+[...sessions.values()].flat().length*26;
    node(0,center,25,label(group));
    for(const batch of sessions.values()){
      const sy=y+batch.length*26;
      const sid=batch[0].session;
      node(32,sy,19,sid?sid.slice(-5):'개별',null,sid||'세션 없음');
      edge(25,center,32,sy);
      for(const item of batch){
        const pos=y+26;
        edge(51,sy,58,pos);
        nodes.set(item.id,pos);
        node(58,pos,36,item.preview||item.title,()=>open(item),item.title+' '+item.preview);
        y+=52;
      }
    }
  }
  for(const item of items)for(const id of item.refs||[]){
    if(id!==item.id&&nodes.has(id))edge(94,nodes.get(item.id),94,nodes.get(id),true);
  }
  graph.insertAdjacentHTML('afterbegin',`<svg aria-hidden="true" width="100%" height="${y}" viewBox="0 0 100 ${y}" preserveAspectRatio="none" fill="none" stroke="var(--accent)">${edges.join('')}</svg>`);
  host.append('그룹 → 세션 → 기록 · 점선은 문서 링크',graph);
}
