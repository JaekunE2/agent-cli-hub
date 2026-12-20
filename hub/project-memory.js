'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID, createHash} = require('node:crypto');
const {sanitizeShareText} = require('./session-share');

async function stat(file) {
  try { return await fs.lstat(file); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}
async function directory(dir, create) {
  if (create) await fs.mkdir(dir,{recursive:true, mode:0o700});
  const s = await stat(dir);
  if (s && !s.isDirectory()) throw Error('Unsafe memory directory');
  return !!s;
}
async function usage(dir, result={bytes:0,notes:0}) {
  for (const entry of await fs.readdir(dir,{withFileTypes:true})) {
    if (entry.name === '.obsidian' || entry.name === '.trash') continue;
    const file = path.join(dir,entry.name);
    const s = await stat(file);
    if (s?.isDirectory()) await usage(file,result);
    else if (s?.isFile()) {
      result.bytes += s.size;
      if (/\.md$/i.test(file)) result.notes++;
    }
  }
  return result;
}

module.exports = function memory(root, token) {
  const clean = text => sanitizeShareText(text,{maskPaths:false,extraSecrets:[token]});
  return async function run(b) {
    if (!b) return {root,...(await directory(root,false) ? await usage(root) : {bytes:0,notes:0})};
    if (typeof b.cwd!=='string' || !path.isAbsolute(b.cwd) || /[\x00-\x1f]/.test(b.cwd)
      || /^(\\\\|\/\/)/.test(b.cwd)) return {error:'로컬 작업 폴더를 선택하세요.'};
    const cwd = path.resolve(b.cwd);
    if (b.action==='prepare') {
      if (typeof b.text!=='string' || !b.text.trim() || b.text.length>12000 ||
          typeof b.task!=='string' || b.task.length>800) return {error:'전달할 내용을 확인하세요.'};
      if (!(await fs.stat(cwd).catch(()=>null))?.isDirectory()) return {error:'작업 폴더가 없습니다. 폴더를 다시 선택하세요.'};
      return {cwd,text:clean(b.text),task:clean(b.task)};
    }
    const key = process.platform==='win32' ? cwd.toLowerCase() : cwd;
    const slug = path.basename(key).replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,48) || 'root';
    const dir = path.join(root,slug+'-'+createHash('sha256').update(key).digest('hex').slice(0,16));
    if (!['save','list','read'].includes(b.action)) return {error:'잘못된 작업입니다.'};
    const save = b.action==='save';
    if (save && (typeof b.text!=='string' || !b.text.trim() || b.text.length>12000))
      return {error:'1~12,000자까지 기록할 수 있습니다.'};
    if (!await directory(root,save) || !await directory(dir,save))
      return save || b.action==='read' ? {error:'기록을 찾을 수 없습니다.'} : {notes:[]};
    if (save) {
      const now = new Date().toISOString();
      const id = now.replace(/:/g,'-')+'-'+randomUUID()+'.md';
      const source = String(b.source||'Hub').replace(/[^a-zA-Z0-9_:# .-]/g,'').slice(0,120);
      const note = clean('# '+now+' · '+source+'\n\n'+b.text.trim()+'\n');
      await fs.writeFile(path.join(dir,id),note,{flag:'wx',mode:0o600});
      return {id};
    }
    return readNotes(dir,b,clean);
  };
};

async function readNotes(dir,b,clean) {
  const names = (await fs.readdir(dir)).filter(name=>
    /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9-]{36}\.md$/.test(name)
  ).sort().reverse();
  const query = String(b.query||'').trim().toLowerCase();
  const notes = [];
  for (const id of names) {
    if (b.action==='read' && id!==b.id) continue;
    const file = path.join(dir,id);
    const s = await stat(file);
    if (!s?.isFile() || s.nlink!==1 || s.size>65536) continue;
    const text = clean(await fs.readFile(file,'utf8'));
    if (b.action==='read') return {text};
    if (query && !text.toLowerCase().includes(query)) continue;
    const [title,...body] = text.split('\n');
    notes.push({id,title:title.replace(/^# /,'').slice(0,120),preview:body.join(' ').trim().slice(0,90)});
    if (notes.length===30) break;
  }
  return b.action==='read' ? {error:'기록을 찾을 수 없습니다.'} : {notes};
}
