'use strict';
// Run before packaging from Git. Never stage the user's working tree.
const {execFileSync}=require('node:child_process');
const root=require('node:path').resolve(__dirname,'..');
const list=(...args)=>execFileSync('git',['ls-files','-z',...args,'--','public','i18n',':(top,glob)hub/*.js','tests'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
const missing=list('--others','--exclude-standard');
const changed=list('--modified');
if(missing.length || changed.length){
  console.error('Untracked:',missing.length,'Modified outside index:',changed.length);
  for(const f of [...missing,...changed].filter(f=>!f.startsWith('tests/'))) console.error(f);
  process.exitCode=1;
}
