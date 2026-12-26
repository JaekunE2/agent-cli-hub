'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {writeJsonAtomic}=require('./vault-formats');
const valid=key=>typeof key==='string'&&/^[a-f0-9]{32}$/.test(key);
const filename=(base,key)=>path.join(base,'data','group-wiki',key+'.json');
const cache=new WeakMap();
function expand(base,group){
  const {wikiRef,...meta}=group;
  if(!wikiRef)return group;
  if(!valid(wikiRef))throw Error('문서 참조가 올바르지 않습니다.');
  if(!cache.has(group)){
    const doc=JSON.parse(fs.readFileSync(filename(base,wikiRef),'utf8'));
    if(doc.id!==group.id||typeof doc.note!=='string')throw Error('문서 그룹을 확인하세요.');
    cache.set(group,doc);
  }
  return {...meta,...cache.get(group)};
}

// Publish immutable bodies before changing the index. Old references remain valid on failure.
function save(file,clean,current){
  const base=path.dirname(file);
  const groups=clean.groups.map(g=>{
    const prev=current.get(g.id);
    const {note,noteFormat,wiki,wikiVersions,wikiTrash,wikiRef:unused,...meta}=g;
    if(typeof note!=='string' && prev?.wikiRef)
      return {...meta,wikiRef:prev.wikiRef,noteAt:prev.noteAt,hasNote:prev.hasNote};
    const src=typeof note==='string'||!prev?g:prev;
    if(!src.note&&!src.wiki?.length&&!src.wikiTrash?.length&&!src.wikiVersions?.length)
      return {...meta,noteAt:src.noteAt,hasNote:false};
    const wikiRef=randomUUID().replaceAll('-','');
    writeJsonAtomic(filename(base,wikiRef),{id:g.id,note:src.note||'',noteFormat:src.noteFormat,
      wiki:src.wiki,wikiTrash:src.wikiTrash,wikiVersions:src.wikiVersions});
    return {...meta,noteAt:src.noteAt,hasNote:!!(src.note||src.wiki?.length),wikiRef};
  });
  writeJsonAtomic(file,{...clean,groups});
  const keep=new Set(groups.map(g=>g.wikiRef));
  for(const {wikiRef} of current.values()){
    if(valid(wikiRef)&&!keep.has(wikiRef)){
      try{fs.unlinkSync(filename(base,wikiRef))}catch(e){if(e.code!=='ENOENT')console.warn('wiki cleanup',e.code)}
    }
  }
}
module.exports={expand,save};
