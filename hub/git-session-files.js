'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');


// Look only at recorded edits when the panel opens. Never scan a project tree.
module.exports = async function sessionFiles(doc, start, selected) {
  const cache = new Map(), groups = new Map(), seen = new Set();
  async function rootOf(dir) {
    if (!dir || !path.isAbsolute(dir) || /^[\\/]{2}/.test(dir)) return;
    if (cache.has(dir)) return cache.get(dir);
    let root;
    try {
      await fs.stat(path.join(dir,'.git'));
      root = {root:await fs.realpath(dir),dir};
    } catch (e) {
      const parent = path.dirname(dir);
      if (e.code==='ENOENT' && parent!==dir) root = await rootOf(parent);
    }
    cache.set(dir,root);
    return root;
  }
  const msgs = doc?.msgs || [];
  let partial = false;
  for (let i=msgs.length; i>=0; i--) {
    const work = i===msgs.length ? doc?._work : msgs[i]?.workResult;
    if (work?.moreFiles) partial=true;
    for (const f of work?.files || []) {
      if (!f.path || /^(?:[\\/]{2})|[\x00-\x1f]/.test(f.path)) continue;
      const file = path.resolve(start,f.path);
      if (seen.has(file)) continue;
      if (seen.size>=200) { partial=true; break; }
      seen.add(file);
      const repo = await rootOf(path.dirname(file));
      if (!repo) continue;
      const {root,dir}=repo;
      const rel = path.relative(dir,file);
      if (path.isAbsolute(rel) || rel.startsWith('..'+path.sep)) continue;
      if (!groups.has(root)) groups.set(root,{root,files:[]});
      groups.get(root).files.push(rel.split(path.sep).join('/'));
    }
    if (seen.size>=200) { partial=true; break; }
  }
  const repos = [...groups.values()];
  const startRoot = repos.length ? (await rootOf(start))?.root : undefined;
  const suggested = !selected && !partial && repos.length===1 && repos[0].root!==startRoot
    ? repos[0].root : undefined;
  if (startRoot && !groups.has(startRoot)) repos.push({root:startRoot,files:[]});
  return {repos, suggested, partial, startRoot};
};
