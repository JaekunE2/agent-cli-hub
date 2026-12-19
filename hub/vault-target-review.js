'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {pointsInside,isSymlinkOrJunction}=require('./vault-formats');

function slot(dir,item){
  const file=path.join(dir,item.name);
  if(isSymlinkOrJunction(file))return pointsInside(file,item.path)?'linked':'otherLink';
  return fs.existsSync(file)?'conflict':'empty';
}

function endpoint(cfg){
  const url=cfg.url||cfg.httpUrl||cfg.serverUrl;
  if(!url)return [cfg.command,cfg.args||[],cfg.env||{}];
  const headers={...cfg.headers};
  if(cfg.bearer_token && !Object.keys(headers).some(k=>k.toLowerCase()==='authorization'))
    headers.Authorization=`Bearer ${cfg.bearer_token}`;
  return [url,headers];
}

module.exports=function review(state,{cliPaths,readRawCliMcps,readMcps,detectCli}){
  const paths=cliPaths(), servers=readMcps();
  for(const [id,cli] of Object.entries(state.clis)){
    const cfg=paths[id];
    if(detectCli)try{cli.installed=!!detectCli(id);}catch{}
    const raw=readRawCliMcps(id,paths);
    const skillsFound=cfg.skillDirs.some(dir=>fs.existsSync(dir));
    cli.searchable=skillsFound || [cfg.mcpFile,...(cfg.extraMcpFiles||[])].some(file=>fs.existsSync(file))||cli.hasHarness;
    cli.skillDirs=cfg.skillDirs;
    cli.scannedSkills=skillsFound;
    cli.scannedMcp=[cfg.mcpFile,...(cfg.extraMcpFiles||[])].some(file=>fs.existsSync(file));
    for(const item of state.skills){
      item.slots??={};
      item.slots[id]=cfg.skillDirs.map(dir=>slot(dir,item));
    }
    for(const item of state.mcps){
      const entry=Object.hasOwn(raw,item.name)&&raw[item.name];
      item.slots??={};
      item.slots[id]=[!entry?'empty':entry.enabled===false?'disabled':
        isDeepStrictEqual(endpoint(servers[item.name]),endpoint(entry))?'configured':'different'];
    }
    const file=cfg.harnessFile;
    let current;
    try{current=fs.readFileSync(file,'utf8');}catch{current='';}
    for(const item of state.rules){
      item.slots??={};
      item.slots[id]=[current.includes(`## [규칙: ${item.name}]\n${item.content.trim()}`)?'configured':'empty'];
    }
  }
  return state;
};
