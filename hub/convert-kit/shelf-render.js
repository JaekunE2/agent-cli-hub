function render(){
  box.replaceChildren();
  const home=view==='home'&&!q.value.trim();
  const ids=view==='favorites'?favorites:view==='recent'?recent:null;
  const category=categories[view];
  const lookup=new Map(tools.map(t=>[t.id,t]));
  const byId=arr=>arr.map(id=>lookup.get(id)).filter(Boolean);
  const items=ids?byId(ids):category?tools.filter(t=>t.category===view):tools;
  const term=q.value.trim().toLowerCase();
  const rank=t=>[labels[t.slug],t.title,t.id].reduce((best,v)=>{
    const name=v?.toLowerCase();
    return Math.min(best,name===term?0:name?.includes(term)?1:2);
  },2);
  const matchesQuery=term?items.filter(t=>matches(t,term)).sort((a,b)=>rank(a)-rank(b)):items;
  for(const tab of document.querySelectorAll('nav button')){
    tab.ariaPressed=String(tab.dataset.view===view);
  }
  $('#favorites').textContent=tr('★ 즐겨찾기 ','★ Favorites ')+favorites.length;
  $('#reset').hidden=home;
  $('#clear').hidden=view!=='recent'||!recent.length;
  counter.textContent=tr(home?tools.length+'개 도구':matchesQuery.length+'개',matchesQuery.length+' tools');
  if(home){
    const fav=byId(favorites).slice(0,3);
    if(fav.length)grid(tr('즐겨찾기','Favorites'),fav);
    const wrap=document.createElement('div');
    wrap.className='grid categories';
    for(const [key,[label,desc]] of Object.entries(categories)){
      const b=button('',()=>go(key));
      const num=document.createElement('span'),s=document.createElement('small');
      const count=tools.filter(t=>t.category===key).length;
      if(!count)continue;
      num.textContent=count;
      s.textContent=desc;
      b.append(num,label,s);
      wrap.append(b);
    }
    box.append(wrap);
    const quick=Object.keys(labels).map(slug=>tools.find(t=>t.slug===slug)).filter(t=>t&&!favorites.includes(t.id)).slice(0,6);
    if(quick.length)grid(tr('바로 쓰기','Shortcuts'),quick);
    return;
  }
  const titles=english?{favorites:'Favorites',recent:'Recent',all:'All tools'}:{favorites:'즐겨찾기',recent:'최근 사용',all:'모든 도구'};
  const title=category?.[0]||titles[view]||tr('검색 결과','Results');
  grid(title,matchesQuery);
  if(!matchesQuery.length){
    const p=document.createElement('p');
    p.textContent=q.value?tr('검색 결과가 없습니다.','No matches.'):view==='favorites'?tr('도구 옆 ☆를 눌러 여기에 추가하세요.','Select ☆ to add a tool.'):tr('최근 사용한 도구가 없습니다.','No recent tools.');
    box.append(p,button(tr('카테고리 보기','Browse categories'),()=>go('home')));
  }
}
q.oninput=()=>{render();scrollTo(0,0)};
q.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();go('home')}
  if(e.key==='Enter'&&!e.isComposing&&q.value.trim())box.querySelector('.open')?.click();
};
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>go(b.dataset.view);
$('#reset').onclick=()=>go('home');
$('#clear').onclick=()=>{
  recent=[];
  port.postMessage({op:'clear'});
  render();
};
