'use strict';
const path=require('node:path');
const fs=require('node:fs');

module.exports=async function commitFiles(params,run) {
  const cwd=params.get('cwd'), hash=params.get('hash');
  if (!cwd || !path.isAbsolute(cwd) || !fs.existsSync(path.join(cwd,'.git')) ||
      !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash)) throw Error('Invalid Git commit.');
  const git=async(...args)=>(await run('git',args,{cwd,timeout:8000,maxBuffer:2*1024*1024,
    env:{GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_LITERAL_PATHSPECS:'1'}})).stdout;
  const visible=await git('for-each-ref','--contains='+hash,'--count=1','--format=%(objectname)','refs/heads','refs/remotes');
  if (!visible.trim()) await git('merge-base','--is-ancestor',hash,'HEAD');
  const [id,parent]=(await git('rev-list','--parents','-n','1',hash,'--')).trim().split(' ');
  if (hash!==id) throw Error('Invalid Git commit.');
  const args=['diff-tree','--root','--no-commit-id','-r','--no-ext-diff','--no-textconv','--no-renames',
    ...(parent?[parent]:[]),hash];
  const [names,stats]=await Promise.all([
    git(...args,'--name-status','-z','--'),
    params.has('file') ? '' : git(...args,'--numstat','-z','--').catch(()=>'')
  ]);
  const parts=names.split('\0');
  const files=[];
  for (let i=0;i+1<parts.length;i+=2) files.push({status:parts[i],path:parts[i+1]});
  if (stats) require('./git-line-stats').attach(files,stats);
  if (!params.has('file')) return {ok:true,files,parent};
  const file=params.get('file');
  if (!files.some(f=>f.path===file)) throw Error('File not in commit.');
  const patch=await git(...args,'-p','--',file);
  return {ok:true,patch:patch.slice(0,160000),truncated:patch.length>160000};
};
