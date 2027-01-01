'use strict';
// The executable under test generates every count and duration. Feed it only synthetic loopback data.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const exec=require('node:util').promisify(require('node:child_process').execFile);
module.exports=dir=>{
  const token=require('node:crypto').randomUUID();
  const exe=path.join(dir,'ccd.exe');
  fs.copyFileSync(path.join(require('../../scripts/native-check-assets.cjs')().bin,'ccd.exe'),exe,fs.constants.COPYFILE_EXCL);
  async function read(source){
    const server=http.createServer(async(req,res)=>{
      if(req.method!=='GET'||req.headers['x-token']!==token)return res.writeHead(403).end();
      try{
        const result=await source(req.url);
        res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(result??{}));
      }catch{res.writeHead(400).end('{}')}
    });
    await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
    try{
      const env={SystemRoot:process.env.SystemRoot,USERPROFILE:dir,HOME:dir,TEMP:dir,TMP:dir,HUB_DIR:dir,
        CCD_TOKEN:token,CCD_PORT:String(server.address().port)};
      const {stdout}=await exec(exe,['hud-brief'],{cwd:dir,windowsHide:true,env});
      const result=JSON.parse(stdout);
      assert.equal(result.version,1);
      return result;
    }finally{await new Promise(done=>server.close(done))}
  }
  const empty={terms:[],attention:[],activeApiChats:[]};
  const summary=(snapshot=empty,work)=>read(route=>route==='/api/overview'?snapshot:
    route==='/api/work-summary'?work:{available:false});
  // For strict "over N minutes" tests, align the fixture's timestamp with ccd's millisecond clock.
  // Calibrate using only the sampling time, before inspecting any computed metrics.
  async function timed(snapshot,now,exact=false){
    const delays=[];
    for(let i=0;i<(exact?20:1);i++){
      let start,anchor;
      const result=await read(route=>{
        if(route!=='/api/overview')return {};
        start=Date.now();
        anchor=start+(delays[Math.floor(delays.length/2)]||0);
        return {...snapshot,terms:snapshot.terms.map(t=>t.attentionSince==null?t:
          {...t,attentionSince:anchor-(now-t.attentionSince)})};
      });
      const drift=result.at-anchor;
      if(exact?drift===0:drift>=0&&drift<1000)return result;
      delays.push(result.at-start);
      delays.sort((a,b)=>a-b);
    }
    throw Error('Failed to align the local HUD sampling clock');
  }
  return {read,summary,timed};
};
