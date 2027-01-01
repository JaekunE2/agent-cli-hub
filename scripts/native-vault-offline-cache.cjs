'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=(env,need)=>{
  const name='.claude/plugins/marketplaces/claude-plugins-official/plugins/skill-creator/skills/skill-creator/scripts/quick_validate.py';
  const src=path.join(process.env.USERPROFILE,name);
  need(fs.existsSync(src)&&fs.lstatSync(src).isFile()&&fs.statSync(src).size<=32768,'skill-creator 검증 파일 없음');
  const validator=fs.readFileSync(src);
  need(require('node:crypto').createHash('sha256').update(validator).digest('hex')==='67cf5703402013936c8fb75ad6a1afecd8841d45cc5e606b634eb05825fde365','skill-creator 검증 파일 버전 불일치');
  const dst=path.join(env.USERPROFILE,name);
  fs.mkdirSync(path.dirname(dst),{recursive:true});
  fs.writeFileSync(dst,validator,{flag:'wx'});
  const cache=process.env.UV_CACHE_DIR||path.join(process.env.LOCALAPPDATA,'uv/cache');
  const copy=rel=>{
    const src=path.join(cache,rel);
    need(!path.isAbsolute(rel)&&!rel.split(/[\\/]/).includes('..')&&fs.existsSync(src),'uv 오프라인 캐시 불완전');
    fs.cpSync(src,path.join(env.UV_CACHE_DIR,rel),{recursive:true,errorOnExist:true,force:false,
      filter:f=>{need(!fs.lstatSync(f).isSymbolicLink(),'uv 캐시 링크 제외');return true}});
  };
  // Reuse a resolved environment and public index metadata only. No wheel downloads or installs.
  need(fs.existsSync(cache),'uv 오프라인 캐시 없음');
  let ref;
  const link=fs.globSync('environments-v2/*/*',{cwd:cache}).find(f=>{
    if(!/^[a-f0-9]{16}$/.test(path.basename(f)))return false;
    const file=path.join(cache,f);
    if(!fs.lstatSync(file).isFile()||fs.statSync(file).size>64)return false;
    ref=fs.readFileSync(file,'utf8');
    return /^archive-v0\/[\w-]+$/.test(ref)&&fs.existsSync(path.join(cache,ref,'Lib/site-packages/skillevaluator-1.5.0.dist-info'));
  });
  need(link,'skillevaluator 1.5.0 오프라인 환경 없음');
  copy(ref);
  copy(link);
  for(const pkg of fs.readdirSync(path.join(cache,ref,'Lib/site-packages'))){
    const m=pkg.match(/^([a-z0-9_]+)-([.0-9]+)\.dist-info$/i);
    if(!m)continue;
    const mod=m[1].replaceAll('_','-').toLowerCase();
    copy('simple-v24/pypi/'+mod+'.rkyv');
    const base='wheels-v6/pypi/'+mod;
    const files=fs.globSync(base+'/'+m[2]+'-*',{cwd:cache});
    need(files.length,'uv 패키지 메타데이터 없음');
    for(const file of files)if(/-(?:(?:py2\.)?py3|cp313)-[^/\\.]+(?:\.http|\.msgpack)?$/.test(file)&&fs.lstatSync(path.join(cache,file)).isFile())copy(file);
  }
};
