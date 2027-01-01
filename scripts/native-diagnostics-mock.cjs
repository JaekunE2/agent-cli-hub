'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),a=require('node:assert/strict');
const hub=path.resolve('hub');
const {unzipSync}=require(require.resolve('fflate',{paths:[hub,path.join(hub,'node_modules/.office-editors')]}));

module.exports=async(dir,key)=>{
  const events=[];
  const mock={events,fail:'',safe:raw=>{
    const text=String(raw);
    a.ok(!text.includes(key)&&!/(?:\.token|private-marker|fixture-secret|sample-private-folder)/i.test(text),'sensitive report data');
  }};
  const server=http.createServer(async(req,res)=>{
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks),route=req.url.split('?')[0];
    const send=(value,status=200)=>{
      res.writeHead(status,{'content-type':'application/json'});
      res.end(JSON.stringify(value));
    };
    if(req.method==='GET')return send({ok:true,posts:[]});
    if(route==='/api/posts'){
      events.push({kind:'chbook',body});
      return send({post:{id:'qa-post'}},mock.fail==='chbook'?503:200);
    }
    if(route==='/api/webhooks/123/abc'){
      events.push({kind:'discord',body,type:req.headers['content-type']});
      return send({id:'qa-msg'},mock.fail==='discord'?503:200);
    }
    return send({},404);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port;
  fs.mkdirSync(dir+'/.agent-cli-hub',{recursive:true});
  fs.writeFileSync(dir+'/.agent-cli-hub/chbook.json',JSON.stringify({url,hubId:'chb-wave-3333',
    displayName:'QA',sessionLabel:'private-marker',pcName:'private-marker',envSummary:'private-marker'}));
  fs.writeFileSync(dir+'/data/webhooks.json',JSON.stringify({discord:url+'/api/webhooks/123/abc'}));
  fs.writeFileSync(dir+'/server.log','fixture-log\n.token = '+key+'\nBearer fixture-secret\nD:\\sample-private-folder\\logs\n/home/qa/sample-private-folder/report.txt');
  mock.close=()=>new Promise(resolve=>server.close(resolve));
  mock.check=({body,type,kind})=>{
    mock.safe(body);
    if(kind==='chbook'){
      const row=JSON.parse(body);
      a.ok(row.channel==='env-issues'&&row.body.includes('QA note')&&!body.includes('fixture-log'));
      a.ok(!row.attachments&&!row.dataBase64);
      return;
    }
    a.ok(type.startsWith('multipart/form-data; boundary='));
    const start=body.indexOf('PK\x03\x04'),end=body.lastIndexOf('\r\n--');
    a.ok(start>0&&end>start);
    const files=unzipSync(body.subarray(start,end));
    for(const bytes of Object.values(files))mock.safe(Buffer.from(bytes));
    a.ok(Buffer.from(files['server.log.tail.txt']).includes('fixture-log'));
    a.ok(files['attachments/attachment-1.png']?.length>0);
  };
  return mock;
};
