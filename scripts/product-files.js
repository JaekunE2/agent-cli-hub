'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

module.exports=function productFiles(...extensions){
  const cwd=path.resolve(__dirname,'..');
  const sources=['hub','desktop','apps','relay-worker','ai-usage','research-harness','scripts',
    ...extensions.map(ext=>':(glob)*.'+ext)];
  const paths=execFileSync('git',['ls-files','-z','-co','--exclude-standard','--',...sources],
    {cwd,encoding:'utf8',windowsHide:true});
  return paths.split('\0').filter(file=>extensions.includes(path.extname(file).slice(1))
    && fs.lstatSync(path.join(cwd,file)).isFile());
};
