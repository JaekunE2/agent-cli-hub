'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process');
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
test('manual update covers both builds and rejects protected files',{skip:process.platform!=='win32'},t=>{
  const cwd=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'hub-delta-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true,maxRetries:3}));
  const opts={cwd,windowsHide:true,encoding:'utf8'},archive='Agent-CLI-Hub-Update-1.1.0.zip';
  const zip=(...args)=>cp.execFileSync(p.join(process.env.ProgramFiles,'7-Zip','7z.exe'),args,opts);
  const names=['agent-cli-hub.exe','integrity.json','LICENSE'];
  const entries=names.map(path=>{
    fs.writeFileSync(p.join(cwd,path),path);
    return {path,sha256:hash(path)};
  });
  zip('a',archive,...names);
  const archiveSha256=hash(fs.readFileSync(p.join(cwd,archive)));
  function manifest(dir,items){
    fs.mkdirSync(p.join(cwd,dir),{recursive:true});
    fs.writeFileSync(p.join(cwd,dir,'update-manifest.json'),JSON.stringify({
      version:'1.1.0',archive,archiveSha256,entries:items,fileCount:items.length,
    }));
  }
  manifest('.',entries);
  manifest('a',entries.map((e,i)=>i===0?{...e,sha256:hash('a')}:e));
  manifest('b',entries.map((e,i)=>i===1?{...e,sha256:hash('b')}:e));
  const run=out=>cp.spawnSync(process.execPath,[require.resolve('./package-patch.cjs'),out,'.','a','b'],opts);
  const r=run('patch.zip');
  a.equal(r.status,0,r.stderr);
  a.equal(zip('x','-so','patch.zip'),names.slice(0,2).join(''));
  a.match(run('patch.zip').stderr,/EEXIST/);
  const data={path:'hub/data/settings.json',sha256:hash('private')};
  manifest('.',[...entries,data]);
  a.notEqual(run('unsafe.zip').status,0);
  a(!fs.existsSync(p.join(cwd,'unsafe.zip')));
  manifest('.',entries);
  manifest('a',[...entries,data]);
  a.match(run('remove.zip').stderr,/Cannot remove/);
});
