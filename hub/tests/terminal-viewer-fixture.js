'use strict';
// Gate only the selected synthetic viewer. Frames and acknowledgements originate in Rust.
module.exports=(width,test)=>require('./terminal-phase-fixture.cjs')('codex',async env=>{
  const {open,show,write,term,until}=env;
  const wire={input:[],acks:[],frames:[]};
  const page=await open(width,async p=>{
    await p.routeWebSocket(url=>url.pathname==='/ws/term'&&url.searchParams.get('id')===term.id&&!url.searchParams.has('preview'),client=>{
      const server=client.connectToServer(),pending=[],delayed=[];
      wire.inject=data=>client.send(JSON.stringify({type:'data',data}));
      wire.close=async()=>{await client.close();await server.close()};
      wire.release=()=>{
        wire.holdInput=wire.holdAck=false;
        for(const packet of pending.splice(0))server.send(packet);
        for(const ack of delayed.splice(0))client.send(ack);
      };
      client.onMessage(raw=>{
        const m=JSON.parse(raw);
        if(m.type==='viewer')wire.hidden=!m.visible;
        if(m.type==='input'){
          wire.input.push(m.data);
          if(m.seq)wire.lastSeq=m.seq;
          if(wire.holdInput){pending.push(raw);return}
        }
        server.send(raw);
      });
      server.onMessage(raw=>{
        const m=JSON.parse(raw);
        if(m.type==='data'){
          wire.frames.push(m);
          if(m.replay&&wire.report&&m.data.includes('restored'))raw=JSON.stringify({...m,data:m.data+'\x1b[6n'});
        }
        if(m.type==='input-ack'){
          wire.acks.push(m);
          if(wire.holdAck){delayed.push(raw);return}
        }
        client.send(raw);
      });
    });
  });
  write('\x1b[2J\x1b[H─ Worked for 1s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  const screen=async()=>{
    await show(page,'screen');
    await page.locator('#termwrap .xterm-rows').filter({hasText:'ready'}).waitFor();
    await until(()=>wire.frames.length);
  };
  await screen();
  const raw=page.locator('#termwrap .xterm-helper-textarea'),draft=page.locator('#tin');
  if(!await draft.isVisible())await page.click('#tDockToggle');
  await test({...env,page,wire,raw,draft,screen});
});
