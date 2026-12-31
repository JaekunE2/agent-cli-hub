'use strict';
const fs=require('node:fs'),p=require('node:path');
module.exports=(repo,cache,file,run)=>{
  process.env.HUB_PAYLOAD_MANIFEST=file;
  process.env.CARGO_INCREMENTAL='0';
  process.env.CARGO_ENCODED_RUSTFLAGS=['--remap-path-prefix='+repo+'=/src',
    '--remap-path-prefix='+process.env.USERPROFILE+'=/home/build',
    '-Clink-arg=/PDBALTPATH:%_PDB%','-Cstrip=symbols'].join('\x1f');
  run('cargo','build','--manifest-path','desktop/Cargo.toml','--target-dir',cache,
    '--features','tauri/custom-protocol','--release','--locked','--offline','-j','4');
  const exe=p.join(cache,'release/agent-cli-hub.exe');
  if(!fs.readFileSync(exe).includes(fs.readFileSync(file)))throw Error('Manifest not embedded');
  return exe;
};
