'use strict';
const fs=require('node:fs'), path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const digest=raw=>createHash('sha256').update(raw).digest('hex');

// Store immutable text before switching the JSON pointer. The remaining
// metadata supports status and receipt lookups without touching message bodies.
module.exports=file=>{
  const dir=file+'.chats';
  function location(hash){
    if(!/^[a-f0-9]{64}$/.test(hash))throw Error('카드 대화 참조가 잘못되었습니다.');
    return path.join(dir,hash+'.json');
  }
  function pack(chat){
    if(chat.messages.reduce((n,m)=>n+m.text.length,0)<16384)return chat;
    const raw=JSON.stringify(chat.messages.map(m=>m.text));
    const bodyRef=digest(raw),target=location(bodyRef);
    fs.mkdirSync(dir,{recursive:true});
    if(!fs.existsSync(target)){
      const tmp=target+'.'+randomUUID()+'.tmp';
      fs.writeFileSync(tmp,raw,{mode:0o600,flag:'wx'});
      fs.renameSync(tmp,target);
    }else if(fs.readFileSync(target,'utf8')!==raw)throw Error('카드 대화 파일을 확인하세요.');
    return {...chat,bodyRef,messages:chat.messages.map(({text,...meta})=>meta)};
  }
  function unpack(chat){
    if(!chat.bodyRef)return chat;
    const {bodyRef,messages,...header}=chat;
    const raw=fs.readFileSync(location(bodyRef),'utf8');
    if(digest(raw)!==bodyRef)throw Error('카드 대화 내용이 변경되었습니다.');
    const values=JSON.parse(raw);
    if(values.length!==messages.length)throw Error('카드 대화 길이를 확인하세요.');
    return {...header,messages:messages.map((m,i)=>({...m,text:values[i]}))};
  }
  function expand(chats){
    return Object.fromEntries(Object.entries(chats||{}).map(([id,list])=>[id,list.map(unpack)]));
  }
  function release(hash,data){
    if(!hash)return;
    for(const link of Object.values(data.links)){
      for(const list of Object.values(link.subChats||{}))if(list.some(item=>item.bodyRef===hash))return;
    }
    try{fs.rmSync(location(hash),{force:true});}catch{console.warn('카드 대화 파일 정리 보류');}
  }
  return {pack,unpack,expand,release};
};
