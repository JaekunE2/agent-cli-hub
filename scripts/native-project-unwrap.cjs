'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=(dir,raw)=>{
  const match=/^Read the entire UTF-8 project task file at "(.*)"/.exec(raw);
  if(!match)return raw;
  const file=match[1];
  a.match(path.basename(dir),/^native-launch-/);
  a.equal(path.dirname(file),path.join(dir,'data','project-prompts'));
  a.match(path.basename(file),/^[0-9a-f]{64}\.md$/);
  a.equal(fs.realpathSync.native(file),file);
  const bytes=fs.readFileSync(file);
  a.equal(path.basename(file),require('node:crypto').createHash('sha256').update(bytes).digest('hex')+'.md');
  return bytes.toString('utf8');
};
