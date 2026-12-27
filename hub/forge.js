'use strict';
const exec = require('node:util').promisify(require('node:child_process').execFile);

function forge(remote, fetcher=fetch, env=process.env, cli) {
  const parts = /^(?:https:\/\/|(?:ssh:\/\/)?git@)([\w.-]+)[:/]([\w.-]+(?:\/[\w.-]+)+?)(?:\.git)?\/?$/i.exec(remote);
  if (!parts || parts[2].split('/').some(p=>/^\.{1,2}$/.test(p))) throw Error('지원하는 원격 저장소를 확인하세요.');
  const host = parts[1].toLowerCase(), repo = parts[2].replace(/\.git$/i,'');
  if (repo.split('/').some(p=>!p || /^\.{1,2}$/.test(p))) throw Error('원격 경로를 확인하세요.');
  const lab = host !== 'github.com';
  if (lab ? host !== (env.GITLAB_HOST || 'gitlab.com') : repo.split('/').length !== 2) {
    throw Error('GitLab 서버 이름과 GITLAB_HOST 설정을 확인하세요.');
  }
  const base = 'https://'+host+'/'+repo;
  const api = lab ? 'https://'+host+'/api/v4/projects/'+encodeURIComponent(repo) : 'https://api.github.com/repos/'+repo;
  const token = lab ? env.GITLAB_TOKEN : env.GH_TOKEN || env.GITHUB_TOKEN || env.CCD_GITHUB_TOKEN;
  async function call(path,body,page) {
    if (!lab && !token && cli) {
      const result=await cli(repo,path,body,page);
      if(result!==undefined)return result;
    }
    if (body && !token) throw Error((lab?'GITLAB_TOKEN':'GH_TOKEN')+' 설정이 필요합니다.');
    const res = await fetcher(api+path, {
      headers:{Accept:'application/json','Content-Type':'application/json',
        ...(token && (lab ? {'PRIVATE-TOKEN':token} : {Authorization:'Bearer '+token}))},
      redirect:'error',signal:AbortSignal.timeout(8000),
      ...(body && {method:'POST',body:JSON.stringify(body)}),
    });
    if (!res.ok) throw Object.assign(Error('저장소 API 오류 HTTP '+res.status),{httpStatus:res.status});
    if (page?.trace && !body && lab && /^\/jobs\/\d+\/trace$/.test(path)) {
      let tail=Buffer.alloc(0), size=0;
      for await (const bytes of res.body) {
        size+=bytes.length;
        if (size>8*1024*1024) throw Error('로그가 너무 큽니다. GitLab에서 확인하세요.');
        tail=Buffer.concat([tail,bytes]).subarray(-16384);
      }
      return tail.toString('utf8');
    }
    if (page) {
      const next=lab && res.headers?.get?.('x-next-page');
      const link=res.headers?.get?.('link');
      if (lab && next!=null) page.more=!!next;
      else if (link) page.more=/;\s*rel="?next\b/i.test(link);
    }
    return res.json();
  }
  return {lab,repo,base,call};
}

async function repository(cwd,fetcher,env) {
  const git=async args=>(await exec('git',args,{cwd,timeout:4000,windowsHide:true})).stdout.trim();
  const branchName=()=>git(['branch','--show-current']);
  const origin=()=>git(['config','--get','remote.origin.url']);
  const branch=await branchName(), remote=await origin();
  return {...forge(remote,fetcher,env,!fetcher && !env && require('./forge-gh')),branch,
    unchanged:async()=>branch===await branchName() && remote===await origin()};
}

async function paged(call,path,key) {
  const items=new Map(), pages=new Set();
  for(let page=1;;page++){
    // Only use continuation hints. Never forward credentials to a Link URL.
    const info={};
    const rows=await call(path+(path.includes('?')?'&':'?')+'per_page=100&page='+page,undefined,info);
    if(!Array.isArray(rows)) throw Error('리뷰 목록을 확인하세요.');
    const ids=JSON.stringify(rows.map(row=>row[key]));
    if(pages.has(ids) || (!rows.length && info.more)) throw Error('리뷰 페이지를 확인하세요.');
    pages.add(ids);
    for(const row of rows){
      if(!Number.isSafeInteger(row[key]) || row[key]<1) throw Error('리뷰 목록을 확인하세요.');
      items.set(row[key],row);
    }
    if(!(info.more ?? rows.length>=100)) return [...items.values()];
  }
}
module.exports={forge,repository,paged};
