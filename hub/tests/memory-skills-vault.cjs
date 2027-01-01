'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');

function vault(dir,ids){
  const root=path.join(dir,'vault');
  const slots=path.join(dir,'.codex','skills');
  const skills=path.join(root,'skills'),file=path.join(root,'manifest.json');
  const entries=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')).skills||{}:{};
  a.deepEqual(fs.readdirSync(slots),ids);
  a.deepEqual(fs.existsSync(skills)?fs.readdirSync(skills):[],ids);
  a.deepEqual(Object.keys(entries),ids);
  return {entries,slots,skills};
}
function installed(dir,id){
  const {entries,slots,skills}=vault(dir,[id]);
  const row=entries[id],link=path.join(slots,id),target=path.join(skills,id);
  a.equal(row.enabled,true);
  a.deepEqual(row.targets,['codex']);
  a.deepEqual(row.requiredMcps,[]);
  a.match(row.learnedProject,/^[a-f0-9]{64}$/);
  a.ok(fs.lstatSync(link).isSymbolicLink());
  a.equal(fs.realpathSync.native(link),fs.realpathSync.native(target));
  const file=path.join(target,'SKILL.md');
  const text=fs.readFileSync(file,'utf8');
  a.equal(fs.readFileSync(path.join(link,'SKILL.md'),'utf8'),text);
  a.ok(text.startsWith('---\nname: '+id+'\ndescription: '));
  a.ok(!text.includes(dir));
  return text;
}
module.exports={installed,empty:dir=>vault(dir,[])};
