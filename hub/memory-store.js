'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {check,folder,ensure,atomic}=require('./memory-files');
const copy=require('./memory-migrate');
module.exports=function store(base,...opts){
  const config=path.join(path.dirname(base),'memory-paths.json');
  let queue=Promise.resolve();
  return b=>{
    const op=queue.then(()=>run(b));
    queue=op.catch(()=>{});
    return op;
  };
  async function run(b){
    const cfg=await check(config)?JSON.parse(await fs.readFile(config,'utf8')):{};
    if(b?.cwd!==undefined&&(typeof b.cwd!=='string'||!path.isAbsolute(b.cwd)||/^(\\\\|\/\/)|[\x00-\x1f]/.test(b.cwd)))
      return {error:'작업 폴더를 확인하세요.'};
    const project=b?.cwd?folder(b.cwd):null;
    const key=project||'default';
    const main='default' in cfg?cfg.default:base;
    const root=key in cfg?cfg[key]:main;
    const status={root,custom:key in cfg,base:project?main:base};
    if(b?.action==='location')return status;
    if(b?.action==='relocate'){
      if(b.expected!==root)return {error:'저장소가 변경됐습니다. 새로고침하세요.'};
      let target=status.base;
      if(b.reset!==true){
        if(b.parent===null)target=null;
        else{
          const p=b.parent;
          if(typeof p!=='string'||!path.isAbsolute(p)||/^(\\\\|\/\/)|[\x00-\x1f]/.test(p)||!await check(p,true))
            return {error:'기존 로컬 폴더를 선택하세요.'};
          const real=await fs.realpath(p);
          target=path.basename(real)==='Project Memory'?real:path.join(real,'Project Memory');
        }
      }
      if(target&&root&&path.relative(root,target)&&
        [path.relative(root,target),path.relative(target,root)].some(p=>!path.isAbsolute(p)&&p.split(path.sep)[0]!=='..'))
        return {error:'현재 저장소 내부 또는 상위 저장소로 변경할 수 없습니다.'};
      if(target)await ensure(target);
      let count=0;
      if(b.transfer&&target&&root){
        try{count=await copy(root,target,project)}
        catch{return {error:'이전 실패 · 파일 충돌 또는 접근 오류입니다. 기존 연결을 유지합니다.'}}
      }
      if(b.reset===true)delete cfg[key];else cfg[key]=target;
      await atomic(config,JSON.stringify(cfg));
      return {root:target,count};
    }
    if(!root){
      if(!b)return {...status,notes:0,bytes:0};
      if(b.action==='auto')return {enabled:false,disconnected:true};
      if(b.action==='list')return {notes:[],groups:[]};
      if(b.action!=='prepare')return {error:'저장소를 먼저 연결하세요.'};
    }
    return require('./project-memory')(root||base,...opts)(b);
  }
};
