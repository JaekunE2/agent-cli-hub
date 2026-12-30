'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,api})=>{
  const root=path.join(dir,'vault-servers'),script=path.join(root,'mock.cjs'),marker=path.join(dir,'mock-mcp-started');
  fs.mkdirSync(root);
  const route=(k,b,status=200)=>api(b,status,{},{},'vault/'+k);
  const paths={claude:'.claude.json',codex:'.codex/config.toml',agy:'.gemini/config/mcp_config.json'};
  const clis=Object.keys(paths),name='fixture';
  const raw='\ufeff{\r\n  "unrelated"  : 90071992547409931, "mcpServers":{"own":{"command": "personal"}} }';
  const base={claude:raw,codex:'# Keep this\r\n[mcp_servers.own]\r\ncommand = "personal"\r\n',agy:'{"preserve" : "\\u3042"}'};
  const read=k=>fs.readFileSync(path.join(dir,paths[k]),'utf8');
  const write=(k,v)=>{const file=path.join(dir,paths[k]);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,v)};
  for(const cli of clis)write(cli,base[cli]);
  await route('dir',{vaultDir:root});
  fs.copyFileSync(path.join(__dirname,'native-structured-stdio-fake.cjs'),script);
  const save=(opts={})=>route('mcp',{name,action:'save',command:process.execPath,args:[script,marker],targets:clis,
    env:{MCP_FIXTURE_KEY:'never-displayed'},sync:false,...opts});
  const preview=async()=>(await route('sync/preview',{clis,preview:true})).preview;
  const commit=({proof,serverProof},status=200)=>route('sync',{clis,confirmed:true,proof,serverProof},status);
  await save();
  a.equal((await preview()).serverProof,null);
  const verify=async()=>{
    const {proof}=(await route('mcp/preview',{preview:true,name})).preview;
    a.ok((await route('mcp/check',{name,proof,confirmed:true})).check.ok);
  };
  await verify();
  const first=await preview();
  a.ok(first.serverProof);
  a.doesNotMatch(JSON.stringify(first),/never-displayed|mock.cjs|unrelated|personal/);
  for(const k of clis)a.equal(first.profiles[k].servers[0].action,'add');
  await commit({proof:first.proof});
  for(const k of clis)a.equal(read(k),base[k]);
  await require('./native-structured-servers-commit.cjs')({preview,commit,save,verify,read,write,base,script,marker,clis});
};
