'use strict';
// Manual overlay for verified package-desktop candidates of the same version.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict');
const {zipFiles,compare}=require('./check-archive-content.cjs');
const tool=p.join(process.env.ProgramFiles,'7-Zip','7z.exe');
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const [out,target,...bases]=process.argv.slice(2);
assert(bases.length&&/\.zip$/i.test(out),'package-patch.cjs NEW.zip TARGET_DIR BASE_DIR [...]');
const load=dir=>JSON.parse(fs.readFileSync(p.join(dir,'update-manifest.json'),'utf8'));
const goal=load(target),zip=p.resolve(target,goal.archive);
assert.match(goal.version,/^\d+\.\d+\.\d+$/);
assert.equal(goal.archive,'Agent-CLI-Hub-Update-'+goal.version+'.zip');
function index(m){
  assert.equal(m.version,goal.version);
  const files=new Map(m.entries.map(e=>[e.path,e.sha256]));
  assert.equal(files.size,m.fileCount);
  assert(files.has('integrity.json')&&files.has('agent-cli-hub.exe'));
  return files;
}
const files=index(goal),delta=new Set();
for(const dir of bases){
  const base=index(load(dir));
  for(const name of base.keys())assert(files.has(name),'Cannot remove '+name);
  for(const [name,sha] of files)if(base.get(name)!==sha)delta.add(name);
}
assert(delta.size,'No changes');
assert.equal(hash(fs.readFileSync(zip)),goal.archiveSha256);
async function pack(){
  const root=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'hub-patch-'));
  const run=args=>require('node:child_process').execFileSync(tool,args,{cwd:root,windowsHide:true,maxBuffer:128<<20});
  const result=p.join(root,'patch.zip');
  try{
    for(const name of delta){
      assert.match(name,/^(?:agent-cli-hub\.exe|integrity\.json|runtime\/[\w-]+\.exe|hub\/i18n\/en\.json|(?:hub|ai-usage)\/public\/[\w-][\w.-]*\.(?:js|css|html|svg|png|woff2))$/);
      const data=run(['x','-so','-bd',zip,name.replaceAll('/','\\')]);
      assert.equal(hash(data),files.get(name),name);
      const file=p.join(root,name);
      fs.mkdirSync(p.dirname(file),{recursive:true});
      fs.writeFileSync(file,data,{flag:'wx'});
    }
    run(['a','-tzip',result,...delta]);
    await compare(tool,result,root,zipFiles(tool,result,root,delta));
    fs.copyFileSync(result,out,fs.constants.COPYFILE_EXCL);
    console.log(delta.size,'files',fs.statSync(out).size,'bytes',hash(fs.readFileSync(out)));
  }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:3})}
}
pack().catch(e=>{console.error(e.message);process.exitCode=1});
