'use strict';

// Only the CLI's visible, top-level answer block. Do not forward command trees or the composer.
function fragment(lines, agent) {
  const mark = agent==='codex' ? /^•\s+/ : /^●\s+/;
  const first = lines.findLastIndex(s=>mark.test(s));
  if (first<0) return '';
  const out = [lines[first].replace(mark,'')];
  if (/^(?:Working|Ran|Running|Explored|Edited|Added|Deleted|Updated Plan|Called|Searching|Reading|Thinking|Reasoning|Compacting|Waiting)\b|^[\w.-]+\(/i.test(out[0])) return '';
  for (let i=first+1;i<lines.length;i++) {
    const s=lines[i].trimEnd();
    if (/^[›❯]/.test(s)) {
      if (lines.slice(i+1).some(v=>/^[•◦●›❯]/.test(v))) return '';
      break;
    }
    if (/^\s*[└⎿▸]/.test(s)) return '';
    if (/^[^\s]|^\s*(?:[─━]{3}|esc to |tab to |[•◦].*interrupt)/i.test(s)) break;
    out.push(s.slice(2));
  }
  const text=out.join('\n').trimEnd();
  if (/\[\[|Hub SMART|esc to interrupt|HUB_PROGRESS|[│┌┐┘]/i.test(text)) return '';
  return text.slice(-14000);
}

function subscribe(hub,t,ws,url) {
  const agent=hub.agentOf(t);
  if (!['codex','claude'].includes(agent) || String(t.startedAt)!==url.searchParams.get('start')
      || t.exited!==null || !t.vt?.onWriteParsed) return ws.close();
  let last='',lastInput,timer;
  const incremental=url.searchParams.get('delta')==='1';
  const send=()=>{
    timer=null;
    if (t.exited!==null || hub.terms.get(t.id)!==t) return ws.close();
    if (ws.readyState!==1 || t.restoring) return;
    if (ws.bufferedAmount>64000) return schedule();
    const text=fragment(hub.readTerm(t,80),agent);
    const at=t.lastInputAt;
    if (text===last && at===lastInput) return;
    const patch=incremental && at===lastInput && last && text.startsWith(last)
      ? {offset:last.length,delta:text.slice(last.length)} : {text};
    last=text;
    lastInput=at;
    ws.send(JSON.stringify({type:'answer',at,...patch}));
  };
  const schedule=()=>{timer ||= setTimeout(send,100);};
  const sub=t.vt.onWriteParsed(schedule);
  const stop=()=>{clearTimeout(timer);sub.dispose();};
  ws.once('close',stop);
  ws.once('error',stop);
  schedule();
}
module.exports={fragment,subscribe};
