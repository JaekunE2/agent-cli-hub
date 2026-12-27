'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {workerData,parentPort}=require('node:worker_threads');
const textOf=require('./transcript-text');

function sample(file){
  const fd=fs.openSync(file,'r');
  try {
    const size=fs.fstatSync(fd).size;
    const read=(offset,count)=>{
      const buf=Buffer.allocUnsafe(count);
      const n=fs.readSync(fd,buf,0,count,offset);
      return buf.subarray(0,n).toString('utf8').split('\n');
    };
    const head=read(0,Math.min(size,200000));
    const first=head.slice(0,-1);
    const tail=size<=60000?head:read(size-60000,60000).slice(1);
    return [first,tail];
  }finally{fs.closeSync(fd);}
}

const BULK_TRANSCRIPT_DIR = /-work-slot\d+$/i;
function recentSessions(claudeDir,limit) {
  const root = path.join(claudeDir, 'projects');
  const files = [];
  for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    if (BULK_TRANSCRIPT_DIR.test(d)) continue;
    const dir = path.join(root, d);
    let ents; try { ents = fs.readdirSync(dir); } catch { continue; }
    for (const f of ents) {
      if (!f.endsWith('.jsonl')) continue;
      const p = path.join(dir, f);
      try { files.push({ p, mtime: fs.statSync(p).mtimeMs, sessionId: f.slice(0, -6) }); } catch {}
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files.slice(0, limit).map(({ p, mtime, sessionId }) => {
    let cwd = null, firstPrompt = null, title = null, custom = false;
    try {
      const [first,tail]=sample(p);
      for (const line of first) {
        let e; try { e = JSON.parse(line); } catch { continue; }
        cwd = cwd || e.cwd;
        if (e.type === 'custom-title') { title = e.customTitle; custom = true; }
        else if (e.type === 'ai-title' && e.aiTitle && !custom) title = e.aiTitle;
        if (!firstPrompt && e.type === 'user' && !e.isMeta) {
          const t = textOf(e.message?.content);
          if (t && !/^<(command|local-command|system-reminder)/.test(t.trim())) firstPrompt = t.slice(0, 140);
        }
      }
      if (!custom) for (const line of tail) {
        if (line.includes('"custom-title"') || line.includes('"summary"')) {
          try { const e = JSON.parse(line); if (e.customTitle) custom = true; title = e.customTitle || e.summary || title; } catch {}
        } else if (!custom && line.includes('"ai-title"')) {
          // Claude Code names sessions itself ("ai-title"); a /rename (custom-title) always wins
          try { const e = JSON.parse(line); if (e.type === 'ai-title' && e.aiTitle) title = e.aiTitle; } catch {}
        }
      }
    } catch {}
    return { sessionId, cwd, title, firstPrompt, mtime, p };
  });
}

parentPort.postMessage(recentSessions(workerData.dir,workerData.limit));
