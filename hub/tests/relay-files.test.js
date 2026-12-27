const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {Readable}=require('node:stream')
const {createHash}=require('node:crypto')
const send=require('../dots-files')
const {createFiles}=require('../plugins/pickle/files')
const bytes=[Buffer.from([0,255,128]),Buffer.from('한글\n'.repeat(3000))]
const files=bytes.map(b=>({name:'동일.bin',size:b.length,buffer:b.toString('base64')}))
test('Dots preserves both same-name files and removes temp files on failure',async()=>{
  const paths=[]
  await assert.rejects(send(files,async args=>{
    for(const [i,b] of bytes.entries()){
      const file=args[i*4+1]
      paths.push(file)
      assert.deepEqual(fs.readFileSync(file),b)
      assert.equal(args[i*4+3],createHash('sha256').update(b).digest('hex'))
    }
    throw Error('offline')
  }),/offline/)
  assert.equal(paths.some(p=>fs.existsSync(p)),false)
  for(const f of [{size:1},{name:'../file'},{name:'CON'},{buffer:'not valid'}])
    assert.equal((await send([{...files[0],...f}],assert.fail)).ok,false)
})
test('Pickle simultaneous uploads preserve both files',async t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'pickle-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const store=createFiles({dir})
  const records=await Promise.all(bytes.map(b=>store.save(Readable.from([b]),{name:'동일.bin'})))
  assert.notEqual(records[0].path,records[1].path)
  records.forEach((r,i)=>assert.deepEqual(fs.readFileSync(r.path),bytes[i]))
})
