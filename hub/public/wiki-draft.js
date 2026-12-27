// Keep unsaved edits in this browser tab. Never offer them as saved wiki content.
export function wikiDrafts(groupId) {
  const key='hub-wiki-draft:'+groupId;
  const id=p=>p.id || p.draftKey;
  function list() {
    try { return JSON.parse(sessionStorage.getItem(key)) || []; }
    catch { return []; }
  }
  function put(page, value) {
    const saved=list().filter(x=>x.key!==id(page));
    if (value) saved.unshift({key:id(page),...value});
    try {
      if(saved.length) sessionStorage.setItem(key,JSON.stringify(saved));
      else sessionStorage.removeItem(key);
      return true;
    } catch { return false; }
  }
  return {list,put,get:p=>list().find(x=>x.key===id(p))};
}
