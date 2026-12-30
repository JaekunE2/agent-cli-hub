'use strict';
// Standalone mock server for the two-message MCP handshake in the synthetic fixture.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const target=process.argv[2];
a.match(path.basename(process.cwd()),/^hub-mcp-init-/);
a.match(path.basename(path.dirname(target)),/^hub-structured-/);
a.equal(path.basename(target),'mock-mcp-started');
a.equal(process.env.MCP_FIXTURE_KEY,'never-displayed');
a.ok(!Object.keys(process.env).some(k=>/^(ACH_|CCD_|HUB_)/i.test(k)));
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const data=JSON.parse(line);
  fs.appendFileSync(target,data.method+'\n');
  if(data.method==='initialize'){
    a.equal(data.jsonrpc,'2.0');a.equal(data.id,1);
    process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/message'})+'\n');
    process.stdout.write(JSON.stringify({id:1,jsonrpc:'2.0',result:{
      protocolVersion:'2025-06-18',serverInfo:{name:'mock-local'}}})+'\n');
  }else a.equal(data.method,'notifications/initialized');
});
