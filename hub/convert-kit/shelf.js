const $=s=>document.querySelector(s);
const q=$('input'),box=$('main'),counter=$('output');
let tools=[],view='home',favorites=[],recent=[],port;
function button(label,click,cls=''){
  const b=document.createElement('button');
  b.className=cls;
  b.textContent=label;
  b.onclick=click;
  return b;
}
function go(next){
  view=next;
  q.value='';
  render();
  scrollTo(0,0);
  if(!matchMedia('(pointer:coarse)').matches)q.focus({preventScroll:true});
}
function grid(label,list){
  const heading=document.createElement('h2');
  heading.textContent=label;
  const rows=document.createElement('div');
  rows.className='grid';
  rows.append(...list.map(card));
  box.append(heading,rows);
}
function card(t){
  const row=document.createElement('div'),hint=document.createElement('small');
  row.className='card';
  const name=english?t.title:labels[t.slug]||t.title;
  const open=button(name,()=>{
    port.postMessage({op:'open',id:t.id,name,view,query:q.value,y:scrollY});
  },'open');
  open.dataset.tool=t.id;
  open.title=t.description;
  hint.textContent=categories[t.category][0];
  open.append(hint);
  const star=button('',()=>{
    const found=favorites.includes(t.id);
    favorites=found?favorites.filter(s=>s!==t.id):[t.id,...favorites];
    port.postMessage({op:'favorite',id:t.id,enabled:!found});
    if(view==='favorites'||view==='home'&&!q.value){
      const index=[...box.querySelectorAll('.star')].indexOf(star);
      render();
      const stars=box.querySelectorAll('.star');
      const same=box.querySelector('[data-tool="'+t.id+'"]')?.nextElementSibling;
      (same||stars[Math.min(index,stars.length-1)]||$('nav button[aria-pressed=true]')).focus({preventScroll:true});
    }else mark();
  },'star');
  function mark(){
    const active=favorites.includes(t.id);
    star.ariaPressed=String(active);
    star.textContent=active?'★':'☆';
    star.title=tr(name+' 즐겨찾기 '+(active?'해제':'추가'),(active?'Remove from favorites: ':'Add to favorites: ')+name);
    star.setAttribute('aria-label',star.title);
  }
  mark();
  row.append(open,star);
  return row;
}
const catalog=Promise.all(['/tools.json','shelf-ko.json'].map(url=>fetch(url).then(r=>r.json())));
onmessage=async e=>{
  if(e.source!==parent||!e.ports[0])return;
  port=e.ports[0];
  for(const [k,v] of e.data.theme)if(v)document.documentElement.style.setProperty(k,v);
  ({favorites,recent}=e.data);
  const state=e.data.state;
  view=state?.view||'home';
  q.value=state?.query||'';
  try{
    localize(e.data.lang);
    const [data,ko]=await catalog;
    Object.assign(labels,ko);
    const inputs=e.data.inputs||[];
    if(inputs.length){
      const index=await fetch('/file-index.json').then(r=>r.json());
      const limits=new Map(index.tools.map(row=>[row[0],row]));
      tools=data.tools.filter(t=>supports(t,inputs,limits.get(t.id)));
      if(inputs.length>1)tools.sort((a,b)=>(b.accepts.minFiles||1)-(a.accepts.minFiles||1));
    }else tools=data.tools;
    if(inputs.length&&!state)view='all';
    if(inputs.length&&!tools.length){
      counter.textContent=tr('함께 편집할 도구가 없습니다. 정리에서 ZIP으로 묶을 수 있습니다.','No shared editor. Use Organize to create a ZIP.');
      return;
    }
    render();
    if(state){
      box.querySelector('[data-tool="'+state.id+'"]')?.focus({preventScroll:true});
      scrollTo(0,state.y);
    }
  }catch{counter.textContent=tr('목록을 불러오지 못했습니다.','Unable to load tools.')}
};
