'use strict';
function loadWikiStyle(){
  if(document.querySelector('link[data-wiki-style]'))return;
  const link=document.createElement('link');
  link.rel='stylesheet';link.href=hubRelayPrefix+'/wiki-blocks.css';
  link.dataset.wikiStyle='';document.head.append(link);
}
function wikiMap(pages,open){
  const d=openDrawer({title:'전체 연결 지도',width:820,focus:true,bodyHTML:
    '<div class="shared-editor"><input type="search" placeholder="제목이나 경로 검색" aria-label="지도 검색"><select aria-label="지도 분류"><option value="">전체 분류</option></select><small role="status"></small><div data-map></div></div>'});
  const q=s=>d.querySelector(s),filter=q('select'),search=q('input'),host=q('[data-map]');
  const labels={concepts:'주제',entities:'인물·도구',raw:'원문',comparisons:'비교',queries:'질문·답변'};
  const group=p=>p.id.includes('/')?p.id.split('/')[0]:'기타';
  const degree=p=>new Set([...p.out,...p.back]).size;
  const items=pages.map(p=>({...p,group:group(p),count:degree(p)}))
    .sort((a,b)=>a.group.localeCompare(b.group)||b.count-a.count);
  for(const g of new Set(items.map(p=>p.group)))filter.add(new Option(labels[g]||g,g));
  const render=()=>{
    const word=search.value.toLowerCase().trim();
    const shown=items.filter(p=>(!filter.value||p.group===filter.value)&&(p.id+' '+p.title).toLowerCase().includes(word));
    host.replaceChildren();
    q('[role=status]').textContent=shown.length+'개 · 연결 없는 문서 '+shown.filter(p=>!p.count).length+'개 · 번호는 연결 문서 수';
    if(!shown.length){host.textContent='일치하는 문서가 없습니다.';return}
    const positions=new Map(shown.map((p,i)=>[p.id,i*44+22]));
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 100 '+Math.max(1,shown.length*44));
    svg.setAttribute('preserveAspectRatio','none');
    svg.setAttribute('aria-hidden','true');
    svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    host.style.position='relative';host.append(svg);
    for(const p of shown){
      const line=document.createElement('div'),b=document.createElement('button');
      line.style.height='44px';
      b.className='ghost';
      b.style.cssText='width:72%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left';
      b.textContent=p.count+' · '+(labels[p.group]||p.group)+' · '+p.title;
      b.title=p.title+' · '+p.id;
      b.onclick=()=>{d.close(true);open(pages.find(x=>x.id===p.id))};
      line.append(b);host.append(line);
    }
    wikiEdges(svg,shown,positions,host);
  };
  search.oninput=filter.onchange=render;render();
}
function wikiEdges(svg,shown,positions,host){
  const edges=[];
  for(const p of shown){
    const y=positions.get(p.id);
    for(const id of p.out){
      if(id===p.id||!positions.has(id))continue;
      const z=positions.get(id),x=76+Math.min(28,Math.sqrt(Math.abs(z-y)));
      edges.push([p.id,id,'M72 '+y+' C'+x+' '+y+','+x+' '+z+',72 '+z]);
    }
  }
  function path(stroke,opacity){
    const el=document.createElementNS(svg.namespaceURI,'path');
    el.setAttribute('fill','none');el.setAttribute('stroke',stroke);
    el.setAttribute('vector-effect','non-scaling-stroke');el.setAttribute('opacity',opacity);
    svg.append(el);return el;
  }
  path('var(--muted)',.35).setAttribute('d',edges.slice(0,2500).map(e=>e[2]).join(' '));
  const hot=path('var(--accent)',1);
  hot.setAttribute('stroke-width','2');
  const buttons=Array.from(host.querySelectorAll('button'));
  buttons.forEach((b,i)=>{
    const p=shown[i];
    b.onfocus=b.onpointerenter=()=>{
      hot.setAttribute('d',edges.filter(e=>e[0]===p.id||e[1]===p.id).map(e=>e[2]).join(' '));
      const linked=new Set([...p.out,...p.back,p.id]);
      buttons.forEach((node,j)=>node.style.color=linked.has(shown[j].id)?'var(--accent)':'');
    };
  });
  host.onpointerleave=()=>{hot.removeAttribute('d');buttons.forEach(b=>b.style.color='')};
}
