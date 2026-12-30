'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const deps=path.resolve(__dirname,'../hub/node_modules/.office-editors/node_modules');
const PDFDocument=require(path.join(deps,'pdf-lib')).PDFDocument;
const zip=require(path.join(deps,'fflate'));
const exe=path.join(require('./native-check-assets.cjs')().bin,'ccd.exe');
module.exports=async function docs(cwd){
  const src=(name,b)=>fs.writeFileSync(path.join(cwd,name),b,{flag:'wx'});
  const run=(ok,...args)=>{
    const r=spawnSync(exe,['convert',...args],{cwd,encoding:'utf8',windowsHide:true,timeout:20000});
    a.equal(r.status,ok?0:1,args.join(' ')+' '+r.stderr);
    return JSON.parse(r.stdout);
  };
  const make=(tool,out,...files)=>fs.readFileSync(run(true,tool,...files,'--out',out).path);
  a.equal(run(true,'list').tools.length,13);
  src('1.txt','하나\n둘\n하나');
  src('2.md','둘');
  a.equal(String(make('unique','uniq.txt','1.txt')),'하나\n둘');
  a.equal(String(make('join','joined.txt','1.txt','2.md')),'하나\n둘\n하나\n\n둘');
  a.deepEqual(Object.keys(zip.unzipSync(make('zip','a.zip','1.txt','2.md'))),['1.txt','2.md']);
  run(false,'zip','1.txt','1.txt','--out','bad.zip');
  src('t.csv','a,b\r\n"안녕,\n세상",=FORMULA\r\n"data|cell",@test');
  src('q.csv','a,b\n1,2');
  const j=make('csv-json','test.json','t.csv');
  a.equal(JSON.parse(j)[0].a,'안녕,\n세상');
  a(String(make('csv-md','t.md','t.csv')).includes('data\\|cell'));
  a(String(make('csv-merge','sum.csv','t.csv','q.csv')).includes("'=FORMULA"));
  a(String(make('json-csv','out.csv','test.json')).includes("'@test"));
  a.deepEqual(JSON.parse(make('json-format','pretty.json','test.json')),JSON.parse(make('json-min','min.json','test.json')));
  src('invalid.json','[9007199254740993]');
  run(false,'json-min','invalid.json','--out','x.json');
  src('bad.csv','x,z\n"unterminated,1');
  run(false,'csv-json','bad.csv','--out','bad.json');
  await require('./native-convert-pdf.cjs')({src,run,make,PDFDocument});
  console.log('PASS native ccd 13 office converters, parser safeguards and independent PDF/ZIP reopening');
};
if(require.main===module){
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-doccheck-'));
  module.exports(tmp).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
    for(const file of fs.readdirSync(tmp))fs.unlinkSync(path.join(tmp,file));
    fs.rmdirSync(tmp);
  });
}
