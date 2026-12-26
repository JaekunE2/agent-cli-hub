'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {writeJsonAtomic}=require('./vault-formats');
const index=new WeakMap();
const hash=body=>createHash('sha256').update(body).digest('hex');

function describe(body){
  const links=[...body.matchAll(/\[\[([^\[\]\n]{1,80})\]\]/g)].map(m=>m[1].trim().toLowerCase());
  const terms=body.toLowerCase().match(/[\p{L}\p{N}_-]{2,40}/gu)||[];
  return {links:[...new Set(links)],terms:[...new Set(terms)].slice(0,160)};
}

function pages(file){
  const dir=file+'.pages';
  const name=id=>path.join(dir,id+'.json');
  function load(page,active){
    if(typeof page.body==='string')return page;
    const {blob,links=[],terms=[],...meta}=page;
    if(!/^[a-f0-9]{64}$/.test(blob) || !Array.isArray(links) || !Array.isArray(terms))
      throw Error('위키 색인을 확인하세요.');
    index.set(meta,{blob,links,terms});
    let read;
    return Object.defineProperty(meta,'body',{enumerable:true,get(){
      if(read!==undefined)return read;
      const value=JSON.parse(fs.readFileSync(name(blob),'utf8'));
      if(typeof value!=='string'||hash(value)!==blob)throw Error('위키 본문이 손상되었습니다.');
      if(active)read=value;
      return value;
    }});
  }
  function pack(page,active){
    const cached=index.get(page);
    const {id,title,format,parent,updatedAt,deletedAt}=page;
    const meta={id,title,format,parent,updatedAt,deletedAt};
    if(cached)return active?{...meta,...cached}:{...meta,blob:cached.blob};
    const body=page.body,blob=hash(body);
    if(!fs.existsSync(name(blob)))writeJsonAtomic(name(blob),body);
    const record=active?{blob,...describe(body)}:{blob};
    index.set(page,record);
    return {...meta,...record};
  }
  const lists=['wiki','wikiTrash','wikiVersions'];
  function unpack(doc){
    const before=new Set();
    for(const key of lists)doc[key]=(doc[key]||[]).map(row=>{
      if(row.blob)before.add(row.blob);
      return load(row,key==='wiki');
    });
    return ()=>{
      const keep=new Set();
      const data={...doc,formatVersion:2};
      for(const key of lists){
        data[key]=doc[key].map(page=>pack(page,key==='wiki'));
        for(const row of data[key])keep.add(row.blob);
      }
      writeJsonAtomic(file,data);
      for(const blob of before)if(!keep.has(blob) && /^[a-f0-9]{64}$/.test(blob)){
        try{fs.unlinkSync(name(blob));}catch{}
      }
    };
  }
  return unpack;
}
module.exports={pages,index,describe};
