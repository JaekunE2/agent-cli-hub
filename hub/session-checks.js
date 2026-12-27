'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {writeJsonAtomic}=require('./vault-formats');
const {WorkspaceError}=require('./workspace-paths');

module.exports=function checklist(session, generation, input, dir=path.join(__dirname,'data','session-checks')) {
  const fail=(status,msg)=>{ throw new WorkspaceError(status,'CHECKLIST',msg); };
  if (!session) fail(404,'세션을 찾지 못했습니다.');
  if (session.sessionKey.startsWith('term:') && (!session.generation || String(session.generation)!==generation))
    fail(409,'세션이 변경되었습니다. 다시 여세요.');
  if (session.ambiguous && !session.sessionKey.startsWith('term:')) fail(409,'실행 중인 세션에서 여세요.');
  const key=session.termKey && session.generation ? session.termKey+'@'+session.generation : '';
  const canonical=!session.ambiguous && session.nativeKey || key;
  if (!canonical) fail(409,'세션 연결을 확인하세요.');
  const file=id=>path.join(dir,encodeURIComponent(id)+'.json');
  const target=file(canonical);
  if (key && key!==canonical && fs.existsSync(file(key)) && !fs.existsSync(target))
    fs.renameSync(file(key),target);
  const data=fs.existsSync(target)?JSON.parse(fs.readFileSync(target,'utf8')):{revision:0,items:[]};
  if (!input) return data;
  if (input.revision!==data.revision) fail(409,'다른 기기에서 변경했습니다. 최신 목록을 확인하세요.');
  if (!Array.isArray(input.items)||input.items.length>120) fail(400,'120개까지 저장할 수 있습니다.');
  const items=input.items.map(item=>{
    if (typeof item?.text!=='string'||!item.text.trim()||item.text.length>240||typeof item.done!=='boolean')
      fail(400,'항목은 1~240자로 입력하세요.');
    const row={text:item.text.trim(),done:item.done};
    if (item.url) {
      const match=typeof item.url==='string' && item.url.match(/^(https:\/\/[\w.-]+\/[\w./-]+)\/-\/(issues|jobs)\/[1-9]\d*$/);
      if (!match || item.url.length>500) fail(400,'GitLab 주소를 확인하세요.');
      try {
        const site=require('./forge').forge(match[1]);
        if (!site.lab || site.base!==match[1]) throw Error();
      } catch { fail(400,'등록된 GitLab만 연결할 수 있습니다.'); }
      row.url=item.url;
    }
    return row;
  });
  const next={revision:data.revision+1,items};
  writeJsonAtomic(target,next);
  return next;
};
