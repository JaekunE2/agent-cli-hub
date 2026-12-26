'use strict';
const fs=require('node:fs/promises'), path=require('node:path'), os=require('node:os');
const exec=require('node:util').promisify(require('node:child_process').execFile);
let busy=false;

async function check(vault,name,security=false,content){
  if(busy)throw Error('다른 스킬 검사 중입니다.');
  if(typeof name!=='string'||!name.trim()||name!==name.trim()||/[\\/:*?"<>|\x00-\x1f]|^\.+$|^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(name))throw Error('스킬 이름을 확인하세요.');
  if(content!==undefined && (typeof content!=='string'||!content.trim()||content.length>250000))
    throw Error('검사할 SKILL.md 내용을 확인하세요.');
  const {vaultDir,skills}=vault.getState();
  const saved=skills.some(s=>s.name===name);
  if(saved&&!skills.some(s=>s.name===name&&s.enabled===true))throw Error('활성 스킬만 검사할 수 있습니다.');
  if(!saved && content===undefined)throw Error('공통 스킬을 찾지 못했습니다.');
  const source=saved?await require('./skill-snapshot').snapshot(path.join(vaultDir,'skills',name)):null;
  const result=await evaluate(name,source,security,content);
  if(content===undefined&&!security)require('./skill-cache').save(vaultDir,name,source.hash,result);
  return result;
}

async function evaluate(name,source,security=false,content){
  if(busy)throw Error('다른 스킬 검사 중입니다.');
  busy=true;
  let dir;
  try{
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'hub-skill-'));
    const dest=path.join(dir,'skills',name);
    if(source)await source.copy(dest);
    if(content!==undefined){
      await fs.mkdir(dest,{recursive:true});
      await fs.writeFile(path.join(dest,'SKILL.md'),content);
    }
    await fs.access(path.join(dest,'SKILL.md'));
    const args=['--offline','--python','3.13','--from','skillevaluator==1.5.0','skillevaluator',
      'tier1',dest,'--no-llm','--checks','schema,quality,unicode,harness'+(security?',security':''),'-r','json','-o',dir];
    const env={UV_OFFLINE:'1',PYTHONUTF8:'1'};
    for(const [key,value] of Object.entries(process.env))
      if(/^(path|home|userprofile|temp|tmp|systemroot|localappdata|appdata|uv_cache_dir|windir|pathext|comspec)$/i.test(key))env[key]=value;
    try{await exec('uvx',args,{cwd:dir,windowsHide:true,env,timeout:120000});}
    catch(e){if(e.code!==1)throw Error('검사기를 실행하지 못했습니다. Hub PC의 hub 폴더에서 uv 설치 후 npm run skill:setup을 실행하세요.');}
    const report=JSON.parse(await fs.readFile(path.join(dir,'skillevaluator-tier1.json'),'utf8'));
    return require('./skill-report')(report);
  }finally{
    busy=false;
    if(dir)await fs.rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
module.exports=check;

module.exports.evaluate=evaluate;
