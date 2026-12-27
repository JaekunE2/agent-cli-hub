'use strict';
const {sanitizeShareText}=require('./session-share');
const sensitive=/(?:비밀번호|인증\s*코드|주민등록|계좌번호|전화번호|password|passphrase|api[_ -]?key|authorization|bearer|secret|cookie|private key|access[_ -]?token|[\w.+-]+@[\w.-]+\.\w+|https?:\/\/|[A-Za-z0-9_+-]{36,}|(?:\d[- ]?){10,})/i;
function summary(text,token){
  const clean=sanitizeShareText(String(text||''),{extraSecrets:[token]});
  return clean.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g,'').split(/\r?\n/)
    .filter(s=>s.trim()&&!sensitive.test(s)&&!/\[REDACTED|HUB_PROGRESS|Hub memory|Hub SMART|^⚙|^❓|<[^>]+>|ignore previous|이전 지시/i.test(s))
    .map(s=>s.replace(/[\x00-\x1f\x60*#\[\]<>]/g,' ').replace(/\s+/g,' ').trim())
    .filter(Boolean).slice(0,6).join(' ').slice(0,600);
}
function best(text,notes){
  const words=[...new Set(text.toLowerCase().match(/[\p{L}\p{N}._-]{2,}/gu)||[])]
    .filter(w=>!['작업','진행','해줘','수정','다시','추가','해주세요','the','and','this'].includes(w)).slice(0,32);
  const follow=/이어서|이전 작업|계속해|이어가|남은 작업|continue|resume/i.test(text);
  return notes.map(n=>({n,score:words.filter(w=>n.preview.toLowerCase().includes(w)).length}))
    .filter(r=>r.score||follow).sort((a,b)=>b.score-a.score)[0]?.n;
}
module.exports={summary,best};
