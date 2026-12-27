'use strict';
const os=require('node:os');
const http=require('node:http');
const {once}=require('node:events');

function options(interfaces=os.networkInterfaces()){
  const choices={auto:[]};
  for(const [name,rows] of Object.entries(interfaces)){
    for(const a of rows||[]){
      if(a.internal)continue;
      const ip=a.address;
      if(/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^fd7a:115c:a1e0:/i.test(ip))choices.auto.push(ip);
      if(/tailscale|wireguard|netbird|zerotier|openvpn|^wg\d+$/i.test(name)&&
        /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip))
        (choices[name]??=[]).push(ip);
    }
  }
  return choices;
}
function listeners(server,initial,save,available=options){
  let current=initial,active=new Map(),busy=false,issue='';
  function state(){return {...current,ips:[...active.keys()],options:available(),issue}}
  async function update(next){
    if(busy){if(next)throw Error('접속 설정을 적용 중입니다.');return}
    busy=true;
    const created=[];
    try{
      const {vpn,port}=next||current,choices=available();
      if(typeof vpn!=='string'||!Number.isInteger(port)||port<1024||port>65535)throw Error('VPN과 1024~65535 포트를 확인하세요.');
      const ips=vpn!=='off'&&Object.hasOwn(choices,vpn)?choices[vpn]:[];
      if(next&&vpn!=='off'&&!ips.length)throw Error('연결된 VPN을 선택하세요.');
      const pending=new Map();
      for(const ip of new Set(ips)){
        let s=port===current.port&&active.get(ip);
        if(!s){
          s=http.createServer((...args)=>server.emit('request',...args));
          s.on('upgrade',(...args)=>server.emit('upgrade',...args));
          created.push(s);
          s.listen({host:ip,port,exclusive:true});
          await once(s,'listening');
        }
        pending.set(ip,s);
      }
      if(next)save({vpn,port});
      for(const [ip,s] of active)if(pending.get(ip)!==s)s.close();
      active=pending;
      current={vpn,port};
      issue='';
    }catch(e){
      for(const s of created)if(s.listening)s.close();
      issue=e.code?'포트 사용 여부와 VPN 연결을 확인하세요.':e.message;
      if(next)throw Error(issue);
    }finally{busy=false}
    return state();
  }
  return {state,update};
}
module.exports={options,listeners};
