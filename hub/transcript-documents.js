'use strict';
const path = require('node:path');

const folder = (agent,dir) => (agent || 'claude') + '\0' + path.resolve(dir).toLowerCase();

function uuidTime(id) {
  const match = /^([\da-f]{8})-([\da-f]{4})-7/i.exec(id);
  return match ? parseInt(match[1]+match[2],16) : undefined;
}
const minute = id => Math.floor((uuidTime(id) ?? -1) / 60000);

const sortRecent = docs => [...docs.values()].sort((a,b) =>
  (b.lastUserAt || b.mtime || 0) - (a.lastUserAt || a.mtime || 0));
class TranscriptDocuments extends Map {
  #folders = new Map();
  #owners = new Map();
  #recent;
  revision = 0;

  constructor(entries) {
    super();
    for (const [id,doc] of entries || []) this.set(id,doc);
  }

  set(id,doc) {
    const key = typeof doc.cwd==='string' && doc.cwd ? folder(doc.agent,doc.cwd) : undefined;
    if (this.#owners.get(id)?.key!==key) {
      this.#unlink(id);
      if (key) {
        let group = this.#folders.get(key);
        if (!group) {
          group = {key, ids:new Set(), times:new Map()};
          this.#folders.set(key,group);
        }
        this.#owners.set(id,group);
        group.ids.add(id);
        if (doc.agent==='codex') {
          const time = minute(id);
          const ids = group.times.get(time);
          if (ids instanceof Set) ids.add(id);
          else group.times.set(time,ids ? new Set([ids,id]) : id);
        }
      }
    }
    super.set(id,doc);
    this.#invalidate();
    const group = this.#owners.get(id);
    if (group) group.version = undefined;
    return this;
  }

  #invalidate(order = true) {
    this.revision++;
    if (order) this.#recent = null;
  }

  touch(doc, order = true) {
    if (this.get(doc.id)!==doc) return;
    this.#invalidate(order);
    const group = this.#owners.get(doc.id);
    if (group) group.version = undefined;
  }

  get recentOrder() {
    return this.#recent ||= sortRecent(this);
  }

  version(agent,dir) {
    const group = this.#folders.get(folder(agent,dir));
    return group && (group.version ||= Symbol());
  }

  #unlink(id) {
    const group = this.#owners.get(id);
    if (!group) return;
    group.version = undefined;
    this.#owners.delete(id);
    group.ids.delete(id);
    if (!group.ids.size) this.#folders.delete(group.key);
    else if (group.times.size) {
      const time = minute(id), ids = group.times.get(time);
      if (ids===id || (ids instanceof Set && ids.delete(id) && !ids.size)) group.times.delete(time);
    }
  }

  delete(id) {
    this.#invalidate();
    this.#unlink(id);
    return super.delete(id);
  }

  clear() {
    this.#invalidate();
    this.#owners.clear();
    this.#folders.clear();
    super.clear();
  }

  *candidates(agent,dir,start) {
    if (!dir) return;
    const group = this.#folders.get(folder(agent,dir));
    if (!group) return;
    if (agent==='codex' && Number.isFinite(start)) {
      // Two launch minutes and legacy IDs without timestamps.
      const first = Math.floor(start/60000);
      for (const time of [first,first+1,-1]) {
        const ids = group.times.get(time);
        if (ids instanceof Set) for (const id of ids) yield this.get(id);
        else if (ids) yield this.get(ids);
      }
    } else for (const id of group.ids) yield this.get(id);
  }
}

function recordFolder(docs,doc,cwd) {
  if (doc.cwd || !cwd || typeof cwd!=='string') return;
  doc.cwd = cwd;
  if (docs.get(doc.id)===doc) docs.set(doc.id,doc);
}

module.exports = { TranscriptDocuments, recordFolder, uuidTime, sortRecent };
