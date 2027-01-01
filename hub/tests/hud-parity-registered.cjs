'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
// A synthetic ZIP with one AndroidManifest.xml, never installed or executed.
const apk=Buffer.from('UEsDBBQAAAAIAMEOIV7tN8mLDQAAAAsAAAATAAAAQW5kcm9pZE1hbmlmZXN0LnhtbLPJTczLTEstLtG3AwBQSwECFAAUAAAACADBDiFe7TfJiw0AAAALAAAAEwAAAAAAAAAAAAAAAAAAAAAAQW5kcm9pZE1hbmlmZXN0LnhtbFBLBQYAAAAAAQABAEEAAAA+AAAAAAA=','base64');
module.exports=async test=>{
  const events=[],requests=[],issues=[];
  let brief,override;
  const source=http.createServer(async(req,res)=>{
    try{
      const send=data=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(data));
      const h=req.headers;
      for(const key of ['cookie','authorization','x-token','x-custom','referer','origin'])assert.ok(!h[key],key+' must stay in Hub');
      requests.push(req.url);
      if(override){const respond=override;override=null;return respond(res)}
      let raw='';for await(const chunk of req)raw+=chunk;
      if(req.url==='/signal-hud-android.apk'){
        assert.equal(req.method,'GET');
        return res.writeHead(200,{'content-type':'application/vnd.android.package-archive'}).end(apk);
      }
      assert.equal(req.method,'POST');
      assert.equal(h['x-signal'],'1');
      if(req.url==='/hub-brief'){
        assert.equal(h['x-studio'],'1');
        assert.equal(raw,'');
        return send(brief);
      }
      assert.equal(req.url,'/channel');
      const {op,client,text,rev}=JSON.parse(raw);
      events.push(op);
      if(op==='home')return send({state:'idle',rev:'one',messages:['private-fixture']});
      assert.equal(op,'phone');
      assert.equal(rev,'one');
      assert.equal(text,'아래로 스크롤');
      return send({client,rev,steps:[{kind:'scroll',value:'down'}]});
    }catch(e){issues.push(e.message);res.writeHead(400).end()}
  });
  await new Promise((ok,fail)=>source.once('error',fail).listen(0,'127.0.0.1',ok));
  try{
    const url='http://localhost:'+source.address().port+'/widget';
    await require('./phase-fixture.cjs')(async dir=>{
      const webApps=['signal-hud','hud-studio','plain'].map(id=>({id,url,label:id}));
      fs.writeFileSync(dir+'/config.json',JSON.stringify({webApps}));
      brief=await require('./hud-parity-brief.cjs')(dir).summary({
        terms:[{id:'3',responseKind:'approval',exited:null}],attention:[{kind:'projects'}],activeApiChats:[]});
      assert.deepEqual(brief.counts,{wait:1,review:1,reply:0,busy:0});
    },fixture=>test({...fixture,requests,events,apk,once:fn=>{override=fn}}));
    assert.deepEqual(issues,[]);
  }finally{await new Promise(done=>source.close(done))}
};
