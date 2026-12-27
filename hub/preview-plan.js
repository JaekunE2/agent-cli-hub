'use strict';
const path=require('node:path'),fs=require('node:fs/promises');

async function stat(file) {
  try{return await fs.lstat(file);}
  catch(e){if(e.code!=='ENOENT')throw e;}
}

async function settings(root) {
  const file=path.join(root,'.hub-preview.json'),meta=await stat(file);
  if(!meta)return {env:{}};
  try {
    if(!meta.isFile() || meta.size>8192)throw Error();
    const data=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
    const {entry,env={}}=data;
    if(!data || typeof data!=='object' || Array.isArray(data) ||
      !env || typeof env!=='object' || Array.isArray(env) ||
      Object.keys(data).some(key=>!['entry','env'].includes(key)))throw Error();
    if(entry!==undefined && (typeof entry!=='string'||entry.length>260||
       !/^(?:[\w-]+\/)*[\w-]+\.(html|[cm]?js)$/.test(entry)))throw Error();
    for(const [name,v] of Object.entries(env)){
      if(!/^APP_[A-Z0-9_]{1,60}$/.test(name)||typeof v!=='string'||v.length>500||/[\0\r\n]/.test(v))throw Error();
    }
    return {entry,env};
  }catch{throw Error('.hub-preview.json의 시작 파일과 APP_ 환경 변수를 확인하세요.');}
}

async function plan(root){
  const config=await settings(root);
  const names=['index.html','app.cjs','app.mjs','app.js','package.json','package-lock.json','node_modules'];
  const [html,cjs,mjs,js,pkg,lock,modules]=await Promise.all(names.map(n=>stat(path.join(root,n))));
  const node=[cjs,mjs,js].findIndex(f=>f?.isFile());
  const entry=config.entry || (html?.isFile() || node<0 ? 'index.html':names[node+1]);
  return {entry,dynamic:!entry.endsWith('.html'),prepare:!!(pkg?.isFile() && lock?.isFile() && !modules)};
}

module.exports={settings,plan};
