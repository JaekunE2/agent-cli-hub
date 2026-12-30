'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
module.exports=async chat=>{
  const view={querySelector:()=>null},label={},status={},history={},saved={},host={};
  const ui={'#view':view,'[data-gemini-history]':history,'[data-gemini-saved]':saved,
    '[data-gemini-status-text]':label,'[data-gemini-status]':status,
    '[data-gemini-messages]':host,'.typing-dots':{}};
  const ChatFeed={
    openSession:async()=>chat,follow:()=>()=>()=>{},position:()=>null,defer:()=>false,
    patch:(el,rows)=>{el.innerHTML=rows.join('')}
  };
  const script=fs.readFileSync(require.resolve('../hub/public/gemini-chat-ui.js'),'utf8');
  const show=vm.runInNewContext(script+'\nviewGeminiChat',{
    ChatFeed,viewGen:1,$:id=>ui[id],md:s=>s,esc:s=>s||'',setBar(){},
    hydrateSessionReferenceLinks(){},api:async()=>({readOnly:true,chats:[chat]}),AbortSignal
  });
  await show({});
  assert.match(view.innerHTML,/이전 대화를 선택/);
  assert(history.outerHTML.includes(chat.id));
  await show({id:chat.id});
  assert.match(label.textContent,/읽기 전용/);
  assert.equal(status.hidden,false);
  assert.doesNotMatch(view.innerHTML,/textarea|data-gemini-settings|chat-send-btn/);
  for(const m of chat.messages)assert(host.innerHTML.includes(m.text));
};
