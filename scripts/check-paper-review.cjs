'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync:exec,spawnSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'review 논문 '));
const mock=path.join(root,'runtime/mock.exe'),exe=path.join(root,'runtime/paper-review.exe');
const base=path.join(process.env.LOCALAPPDATA||'','Programs/Python');
const python=process.env.CCD_PYTHON||(fs.existsSync(base)&&fs.readdirSync(base)
  .filter(n=>/^Python\d+$/.test(n)).sort((a,b)=>Number(b.slice(6))-Number(a.slice(6)))
  .map(n=>path.join(base,n,'python.exe')).find(f=>fs.existsSync(f)))||'python';
try{
  for(const d of ['hub','runtime','research/paper','research/venue/accepted','research-harness'])
    fs.mkdirSync(path.join(root,d),{recursive:true});
  fs.copyFileSync(process.argv[2]||'dist/native-target/release/paper-review.exe',exe);
  exec('rustc',['scripts/mock-paper-review.rs','-o',mock]);
  fs.writeFileSync(path.join(root,'hub/config.json'),JSON.stringify({gpt:{codex:mock,model:'fixture'}}));
  fs.writeFileSync(path.join(root,'research/venue/VENUE.md'),'Sample venue');
  fs.writeFileSync(path.join(root,'research/venue/ACCEPTED.md'),'fixture');
  exec(python,['-I','-c',String.raw`try:
    import pymupdf as fitz
except ImportError:
    import fitz
for i in range(6):
    doc=fitz.open()
    p=doc.new_page()
    p.insert_text((30,40),f"Secret Author\nprivate@example.org\nAbstract\nPaper text {i}.\nMore paper text here.\nExperimental details here.\nReferences\nHidden reference")
    doc.save(f"research/venue/accepted/{i}.pdf" if i else "research/paper/main.pdf")`],{cwd:root});
  function run(mode,code=0,opts=[],env={}){
    const res=spawnSync(exe,[mode,root,...opts],{cwd:root,encoding:'utf8',env:{...process.env,CODEX_EXE:mock,...env}});
    assert.equal(res.status,code,res.stderr+res.stdout);
    return res.stdout;
  }
  const read=name=>JSON.parse(fs.readFileSync(path.join(root,'research/reviews',name+'.json')));
  const alt=path.join(root,'기존 설정');
  fs.mkdirSync(alt);
  fs.writeFileSync(path.join(alt,'config.json'),JSON.stringify({review:{benchmark_runs:0}}));
  run('benchmark',1,['--dry'],{CCD_HARNESS:alt});
  require('./paper-review-cases.cjs')(run,read,root);
}finally{fs.rmSync(root,{recursive:true,force:true})}
