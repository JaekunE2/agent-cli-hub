'use strict';
const schema='project-wiki-v1';
const empty=g=>!g.note && !g.wiki.length && !g.wikiTrash?.length && !g.wikiVersions.length;

function restore(doc,data){
  if(!empty(doc))return [409,'기존 문서나 이력이 있어 복원을 보류했습니다.'];
  if(data?.schema!==schema || data.id!==doc.id)return [400,'이 프로젝트의 위키 백업을 선택하세요.'];
  const fail=()=>{throw Error('백업 문서 또는 상위 문서 구성을 확인하세요.');};
  const body=s=>typeof s==='string' && s.length<=20000 && !s.includes('\0')?s:fail();
  const format=f=>['markdown','html'].includes(f)?f:fail();
  const date=t=>Number.isSafeInteger(t) && t>=0?t:fail();
  const page=({id,title,format:f='markdown',parent,updatedAt,body:text})=>{
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      typeof title!=='string'||!title.trim()||title.length>80||/[\[\]\x00-\x1f]/.test(title)||
      (id!=='home'&&typeof parent!=='string'))fail();
    return {id,title,format:format(f),parent,updatedAt:date(updatedAt),body:body(text)};
  };
  try{
    const wiki=data.wiki.map(page);
    const wikiTrash=data.wikiTrash.map(p=>({...page(p),deletedAt:date(p.deletedAt)}));
    const wikiVersions=data.wikiVersions.map(page);
    const ids=new Set(['home',...wiki.concat(wikiTrash).map(x=>x.id)]);
    if(wiki.length>100 || ids.size!==wiki.length+wikiTrash.length+1 ||
       new Set(['시작 문서',...wiki.map(x=>x.title.toLowerCase())]).size!==wiki.length+1)fail();
    for(const p of wiki){
      let parent=p.parent;
      for(let i=0;parent!=='home';i++){
        if(i>=wiki.length)fail();
        parent=wiki.find(x=>x.id===parent)?.parent;
        if(!parent)fail();
      }
    }
    const counts=new Map();
    for(const {id} of wikiVersions){
      const n=(counts.get(id)||0)+1;
      if(n>5 || !ids.has(id))fail();
      counts.set(id,n);
    }
    Object.assign(doc,{note:body(data.note),noteFormat:format(data.noteFormat||'markdown'),
      noteAt:date(data.noteAt??0),wiki,wikiTrash,wikiVersions});
    return [200,'home'];
  }catch{return [400,'백업 문서 또는 상위 문서 구성을 확인하세요.'];}
}
module.exports={restore,backup:doc=>({...doc,schema})};
