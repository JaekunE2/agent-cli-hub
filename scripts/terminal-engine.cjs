'use strict';
// Packaged as hub/terminal-engine.js. Only the transport and callback interface stay in JS.
const native = require('../runtime/hub-native.node');
const {StringDecoder} = require('node:string_decoder');
const {EventEmitter} = require('node:events');

exports.spawn = (cmd,args,{cwd,env,cols,rows}) => {
  const events = new EventEmitter();
  const decoder = new StringDecoder('utf8');
  const strings = Object.fromEntries(Object.entries(env).filter(([,v])=>v!=null)
    .map(([k,v])=>[k,String(v)]));
  let handle = native.Terminal.open(cmd,args,cwd,strings,cols,rows,(err,packet)=>{
    if (err) throw err;
    if (!packet[0]) {
      const data = decoder.write(packet.subarray(1));
      if (data) events.emit('data',data);
      return;
    }
    const tail = decoder.end();
    if (tail) events.emit('data',tail);
    handle = null;
    events.emit('exit',{exitCode:packet.readUInt32LE(1)});
    events.removeAllListeners();
  });
  return {
    pid:handle.pid,
    write:data=>handle.write(data),
    resize:(cols,rows)=>handle.resize(cols,rows),
    kill:()=>handle?.kill(),
    onData:fn=>events.on('data',fn),
    onExit:fn=>events.once('exit',fn)
  };
};

Object.assign(exports,require('./checkpoint-compat')(native));
