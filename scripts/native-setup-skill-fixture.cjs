'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const read=p=>fs.readFileSync(p,'utf8');
function write(file,text){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,text);
}
module.exports=t=>{
  const qa=path.resolve('dist/qa');
  fs.mkdirSync(qa,{recursive:true});
  const root=fs.mkdtempSync(path.join(qa,'한글 설치-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const home=path.join(root,'테스트 [홈]'),user=p=>path.join(home,p);
  const copy=(p,text)=>write(path.join(root,p),text);
  for(const file of ['setup.ps1','scripts/setup-guidance.ps1','guidance/CLAUDE-block.md','skills/agent-cli-hub/SKILL.md']){
    copy(file,read(file));
  }
  // Keep registry access out of the copied script, including reads.
  const inert=read('uninstall.ps1')
    .replace(/'HKCU:[^']*'/,"'fixture'")
    .replace('Get-ItemPropertyValue','Read-FixtureValue')
    .replace('Remove-ItemProperty','Remove-FixtureValue');
  a.doesNotMatch(inert,/HKCU:|Registry::|ItemProperty/i);
  copy('uninstall.ps1',[
    'function Read-FixtureValue { $env:FIXTURE_RUN }',
    "function Remove-FixtureValue { 'deleted fixture run' }",inert
  ].join('\n'));
  const system=process.env.SystemRoot;
  const shell=path.join(system,'System32/WindowsPowerShell/v1.0/powershell.exe');
  const run=(script,value='')=>execFileSync(shell,
    ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,script)],
    {cwd:root,windowsHide:true,encoding:'utf8',env:{SystemRoot:system,WINDIR:system,
      USERPROFILE:home,HOME:home,APPDATA:home,LOCALAPPDATA:home,TEMP:root,TMP:root,FIXTURE_RUN:value}});
  copy('runtime/ccd.exe','inert, never executed');
  const ccd=path.join(root,'runtime/ccd.exe');
  function probe(body){
    const command='& "'+ccd+'" ls';
    a.ok(body.split(/\r?\n/).includes(command));
    copy('runtime/ccd.ps1',"if ($args[0] -ne 'ls') { exit 1 }; 'fixture ls'");
    copy('probe.ps1','\uFEFF'+command.replace(/\.exe" ls$/,'.ps1" ls'));
    a.equal(run('probe.ps1').trim(),'fixture ls');
  }
  return {root,user,read,write,copy,ccd,probe,setup:()=>run('setup.ps1'),
    uninstall:owned=>run('uninstall.ps1','wscript.exe "'+path.join(root,owned?'launch.vbs':'other.vbs')+'"')};
};
