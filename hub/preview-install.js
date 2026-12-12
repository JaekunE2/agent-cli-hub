'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);
const {managed}=require('./preview-node');

module.exports=async function install(root,run=exec) {
  await managed(root);
  const modules=path.join(root,'node_modules');
  const exists=async file=>fs.lstat(file).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
  if(await exists(modules)) throw Error('기존 node_modules는 변경하지 않습니다.');
  const tmp=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'hub-npm-'));
  try {
    for (const name of ['package.json','package-lock.json']) {
      const file=path.join(root,name);
      if(!(await exists(file)) || !(await fs.lstat(file)).isFile()) throw Error(name+' 파일이 필요합니다.');
      await fs.copyFile(file,path.join(tmp,name));
    }
    const locked=JSON.parse(await fs.readFile(path.join(tmp,'package-lock.json'),'utf8'));
    if(!locked.packages || Object.values(locked.packages).some(p=>p.link || p.resolved && !p.resolved.startsWith('https://registry.npmjs.org/')))
      throw Error('공개 npm 패키지로 구성된 단일 프로젝트만 지원합니다.');
    const args=['ci','--ignore-scripts','--no-audit','--no-fund','--registry=https://registry.npmjs.org/'];
    const windows=process.platform==='win32';
    if(windows)args.unshift(path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'));
    try {
      await run(windows?process.execPath:'npm',args,{cwd:tmp,windowsHide:true,timeout:120000,
        env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:tmp,TMP:tmp,
          HOME:tmp,USERPROFILE:tmp,npm_config_userconfig:path.join(tmp,'empty.npmrc')}});
    } catch {throw Error('npm 의존성 준비 실패 · 잠금 파일과 레지스트리 연결을 확인하세요.');}
    if(await exists(modules)) throw Error('다른 작업에서 의존성을 준비했습니다.');
    if(await exists(path.join(tmp,'node_modules'))) await fs.cp(path.join(tmp,'node_modules'),modules,{recursive:true,errorOnExist:true,force:false,verbatimSymlinks:true});
  } finally {await fs.rm(tmp,{recursive:true,force:true});}
};
