// Localize only the server's reserved home label. Links and saves use the original title.
export function wikiView(p) {
  return p.id==='home'&&/^시작 문서$/.test(p.title)?{...p,title:'시작 문서'}:p;
}

// Keep unsaved edits in this browser tab. Never offer them as saved wiki content.
export function wikiDrafts(scope) {
  const key='hub-wiki-draft:'+(hubRelayPrefix?hubRelayPrefix+':':'')+scope;
  const id=p=>p.id || p.draftKey;
  function list() {
    try {
      return JSON.parse(sessionStorage.getItem(key) || '[]').filter(x=>
        x?.key && typeof x.title==='string' && typeof x.body==='string');
    }
    catch { return []; }
  }
  function put(page, value) {
    if(!id(page))page.draftKey='new-'+crypto.getRandomValues(new Uint32Array(3)).join('-');
    const saved=list().filter(x=>x.key!==id(page));
    if (value) saved.unshift({key:id(page),...value});
    try {
      if(saved.length) sessionStorage.setItem(key,JSON.stringify(saved));
      else sessionStorage.removeItem(key);
      return true;
    } catch { return false; }
  }
  function draw(host,items,open){
    host.replaceChildren(...items.map(item=>{
      const b=document.createElement('button');
      b.type='button';
      b.className='ghost btn-sm';
      b.dataset.draft=item.key;
      b.textContent='초안 · '+(wikiView(item).title || '(제목 없음)');
      b.onclick=()=>open(item);
      return b;
    }));
  }
  async function discard(page,value){
    if(!await confirmHubAction({title:'편집을 취소할까요?',target:wikiView(value).title,
      detail:'이 탭의 초안을 버립니다. 저장한 문서는 유지됩니다.',action:'초안 버리기'}))return false;
    put(page,null);
    return true;
  }
  return {list,put,draw,discard,get:p=>list().find(x=>x.key===id(p))};
}
