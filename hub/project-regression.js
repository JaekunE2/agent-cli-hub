'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {Script}=require('node:vm');
const {wrap}=require('node:module');

// Check source text without loading the project's modules or running scripts.
module.exports=async function regression(root,changed) {
  const errors=[];
  const candidates=changed.filter(f=>/\.(?:json|c?js)$/i.test(f));
  let checked=0;
  for(const file of candidates.slice(0,40)) {
    const target=path.resolve(root,file);
    try {
      if(!target.startsWith(root+path.sep)||await fs.realpath(target)!==target)continue;
      const st=await fs.stat(target);
      if(!st.isFile()||st.size>512*1024)continue;
      const text=(await fs.readFile(target,'utf8')).replace(/^\uFEFF/,'');
      if(file.endsWith('.json'))JSON.parse(text);
      else {
        if(text.includes('import.meta')||/^[ \t]*(?:import\s*[{*'"a-zA-Z]|export\s)/m.test(text))continue;
        new Script(wrap(text.replace(/^#!.*/,'')));
      }
      checked++;
    }catch(e){
      if(e instanceof SyntaxError) {
        errors.push(file);
        checked++;
      }
    }
  }
  return {checked,errors,skipped:candidates.length-checked};
};
