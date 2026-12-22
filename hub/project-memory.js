'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const files=require('./memory-files');
const {randomUUID} = require('node:crypto');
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

module.exports = function memory(root, token, groups=()=>({})) {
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
    const dir = path.join(root,files.folder(cwd));
    if(b.action==='auto'){
      const home=path.resolve(require('node:os').homedir());
      if(key===path.parse(key).root||key===(process.platform==='win32'?home.toLowerCase():home)||
        !(await stat(cwd))?.isDirectory())return {enabled:false,unavailable:true};
      const flag=path.join(dir,'.auto-on');
      const create=b.sessionId?['on','off'].includes(b.mode):b.enabled===true;
      const exists=await directory(root,create)&&await directory(dir,create);
      if(!exists)return {enabled:false,mode:'inherit',projectEnabled:false};
      if(b.sessionId)return files.session(dir,b,await files.check(flag));
      if(create&&!(await stat(flag)))await fs.writeFile(flag,'',{flag:'wx',mode:0o600});
      if(b.enabled===false&&(await stat(flag))?.isFile())await fs.unlink(flag);
      return {enabled:!!(await stat(flag))?.isFile()};
    }
    if (!['save','list','read','remove'].includes(b.action)) return {error:'잘못된 작업입니다.'};
    const save = b.action==='save';
    const links=require('./project-memory-links')(groups()||{},path.basename(dir));
    if (save && (typeof b.text!=='string' || !b.text.trim() || b.text.length>12000))
      return {error:'1~12,000자까지 기록할 수 있습니다.'};
    if (!await directory(root,save) || !await directory(dir,save))
      return save || b.action!=='list' ? {error:'기록을 찾을 수 없습니다.'} : {notes:[],groups:links.groups};
    if(b.action==='remove'){
      if(!files.note.test(b.id)||!await files.check(path.join(dir,b.id)))return {error:'기록을 찾을 수 없습니다.'};
      return files.trash(root,dir,b.id);
    }
    if (save) {
      const now = new Date().toISOString();
      const id = now.replace(/:/g,'-')+'-'+randomUUID()+'.md';
      const source = String(b.source||'Hub').replace(/[^a-zA-Z0-9_:# .-]/g,'').slice(0,120);
      const note = links.prefix(b)+clean('# '+now+' · '+source+'\n\n'+b.text.trim()+'\n');
      await fs.writeFile(path.join(dir,id),note,{flag:'wx',mode:0o600});
      return {id};
    }
    return readNotes(dir,b,clean,links);
  };
};

async function readNotes(dir,b,clean,links) {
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
    const {text,group,session}=links.parse(clean(await fs.readFile(file,'utf8')));
    if(b.action==='list'&&b.sessionId&&b.sessionId!==session)continue;
    if(b.action==='list'&&b.group&&b.group!==group)continue;
    if (b.action==='read') return {text};
    if (query && !text.toLowerCase().includes(query)) continue;
    const [title,...body] = text.split('\n');
    notes.push({id,group,session,refs:links.refs(text),title:title.replace(/^# /,'').slice(0,120),preview:body.join(' ').trim().slice(0,90)});
    if (notes.length===30) break;
  }
  return b.action==='read' ? {error:'기록을 찾을 수 없습니다.'} : {notes,groups:links.groups};
}
