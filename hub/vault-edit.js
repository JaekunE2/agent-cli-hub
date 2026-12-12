'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {safeName,parseSkillFrontmatter}=require('./vault-formats');

function validateFile(dir,name,{createOnly,content,baseContent,skill=false}){
  const value=String(name??'').trim();
  if(!value || value!==safeName(value) || /^[.]|[. ]$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value))
    throw Error('이름에 사용할 수 없는 문자나 예약어가 있습니다.');
  const filename=skill||/\.(md|rules|txt)$/i.test(value)?value:`${value}.md`;
  if(createOnly && fs.readdirSync(dir).some(x=>x.toLowerCase()===filename.toLowerCase()))
    throw Error('이미 등록된 이름입니다. 기존 항목을 수정하세요.');
  const dest=skill?path.join(dir,filename,'SKILL.md'):path.join(dir,filename);
  if(baseContent!==undefined && (!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==baseContent))
    throw Error('편집 중 원본이 변경되었습니다. 초안을 복사하고 원본을 다시 확인하세요.');
  if(skill && createOnly){
    const meta=parseSkillFrontmatter(content);
    if(meta.name!==value || !meta.description) throw Error('폴더와 같은 name 및 description을 머리말에 입력하세요.');
  }
}

function mergePairs(prev,next,keep){
  if(keep===undefined && !next) return prev;
  if((keep!==undefined&&!Array.isArray(keep)) || (next && (typeof next!=='object'||Array.isArray(next))))
    throw Error('잘못된 변수 목록입니다.');
  const pairs=new Map();
  for(const k of keep||[]){
    if(!Object.hasOwn(prev||{},k))throw Error('변수 목록이 변경되었습니다. 다시 확인하세요.');
    pairs.set(k,prev[k]);
  }
  for(const [k,v] of Object.entries(next||{})){
    const key=k.trim();
    if(!key || /[\0\r\n=]/.test(key) || pairs.has(key))throw Error('변수 이름과 중복을 확인하세요.');
    const val=String(v??'');
    pairs.set(key,keep===undefined && val.includes('••••') && Object.hasOwn(prev||{},key)?prev[key]:val);
  }
  return pairs.size?Object.fromEntries(pairs):undefined;
}
module.exports={mergePairs,validateFile};
