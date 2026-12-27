'use strict';
module.exports=function links({groups=[],assignments={}},dir){
  const scope=dir.slice(-16);
  const valid=id=>groups.some(g=>g.id===id)&&/^[\w-]+$/.test(id);
  const lookup=sid=>assignments['sid:'+sid];
  const fromSource=source=>/^(?:codex|claude|agy) ([\w-]{4,120}) #/i.exec(source)?.[1];
  const header=/^\[\[Hub-[a-f0-9]{16}-group-([\w-]+)\|[^\]\r\n]*\]\](?: · \[\[Hub-[a-f0-9]{16}-session-([\w-]+)\|세션\]\])?\r?\n\r?\n/;
  return {
    groups:groups.map(({id,name})=>({id,name})),
    prefix(b){
      const sid=/^[\w-]{4,120}$/.test(b.sessionId||'')?b.sessionId:fromSource(b.source);
      const id=lookup(sid)||assignments['term:'+b.termId]||b.group;
      if(!sid&&!valid(id))return '';
      const group=valid(id)?id:'_ungrouped';
      const name=groups.find(g=>g.id===group)?.name.replace(/[|[\]\r\n]/g,' ')||'미분류';
      return '[[Hub-'+scope+'-group-'+group+'|'+name+']]'+
        (sid?' · [[Hub-'+scope+'-session-'+sid+'|세션]]':'')+'\n\n';
    },
    parse(raw){
      const match=header.exec(raw);
      const text=raw.slice(match?.[0].length||0);
      const session=match?.[2]||fromSource(text.split(' · ')[1])||'';
      const id=lookup(session)||match?.[1];
      return {text,session,group:valid(id)?id:'_ungrouped'};
    },
    refs(text){
      return Array.from(text.matchAll(/\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g),m=>
        m[1].split('/').pop().replace(/\.md$/i,'')+'.md').slice(0,60);
    }
  };
};
