'use strict';
const {redactSecrets}=require('../../ai-delegation');

// Limit lock-screen text to the display name. Never fall back to firstPrompt,
// transcript content, an account, a file path or a launch command.
function clean(value) {
  if (typeof value!=='string') return '';
  const text=value.split(/[\r\n]/,1)[0]
    .replace(/\s*\[Hub SMART\b.*$/i,'')
    .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/^⭐\s*|\s*⇄\s*\S+$/gu,'').replace(/\s+/g,' ').trim();
  if (!text || redactSecrets(text)!==text ||
    /(?:[a-z]:[\\/]|\\\\|(?:^|[\s"'(=])(?:\.\.?|~)?[\\/]\S|https?:|HUB_PROGRESS|<[^>]+>|\b[a-f0-9]{32,}\b)/i.test(text) ||
    /(?:\b(?:token|api[_-]?key|password|secret)\s*[:=]|[?&]t=|^bearer\s)/i.test(text) ||
    /^(?:codex|claude(?: code)?|agy|antigravity(?: cli)?|cursor(?: agent)?|(?:windows )?powershell|windows terminal|pwsh|cmd)(?:\.exe)?(?:\s+(?:-|resume\b).*)?$/i.test(text) ||
    /^(?:[\da-f-]{8,}|\S+\.(?:exe|bat|cmd|ps1))$/i.test(text)) return '';
  const chars=Array.from(text);
  return chars.length<=80 ? text : chars.slice(0,79).join('')+'…';
}

module.exports=function notificationTitle(hub,target,source) {
  const [kind,id]=target.split(':');
  const raw=kind==='term' && !source && hub.terms?.get(id);
  const term=kind==='term' && (source || (raw && hub.termInfo(raw)));
  if (term?.operator) return '관제 세션';
  const sid=kind==='term' ? term?.sessionId || (raw && hub.termSessionId(raw)) : id;
  const aliases=hub.conversationBranches;
  const custom=sid && aliases?.hasTitleSetting?.(sid) ? aliases.getTitle(sid) : term?.customTitle;
  if (custom) return clean(custom);
  const chat=kind==='structured' || kind==='gemini';
  const doc=chat ? source : sid && hub.index?.get(sid);
  const saved=sid && hub.sessionDisplayTitle?.(sid,doc);
  const live=term?.liveTitle?.replace(/^[\p{So}\p{Sk}\s\uFE0F]+/u,'');
  return clean(live) || clean(saved) || clean(term?.title) ||
    (term?.sessionName!==doc?.firstPrompt?.split('\n')[0].slice(0,80) ? clean(term?.sessionName) : '');
};
