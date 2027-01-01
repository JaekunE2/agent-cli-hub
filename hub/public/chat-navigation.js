'use strict';
window.chatNavigation=function(scroll,term){
  if(!scroll?.closest('.chat-shell'))return [];
  return [
    term?.cwd&&!term.remoteRun&&{toolId:'project',label:'프로젝트 상황과 영향',icon:ICO.branch,onClick:()=>openProjectContext(term)}
  ].filter(Boolean);
};
