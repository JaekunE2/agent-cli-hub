'use strict';
module.exports=source=>{
  const begin=source.indexOf('used=new Set(),hits=[];');
  const loop=source.indexOf('const follow=',begin);
  const cutoff=source.indexOf('if(used.has(key))',loop);
  if(begin<0||loop<=begin||cutoff<=loop||!/\.slice\(0,3\);\s*};\s*$/.test(source))
    throw Error('Unexpected memory ranking source');
  return source.slice(0,begin)+'rows=[];\n  '+source.slice(loop,cutoff)+`rows.push({
      n,key,request,body:answer.toLowerCase(),kind:type,
      same:!!sid&&sid===n.session,group:!!group&&group===n.group
    });
  }
  const core=require('../runtime/hub-native.node');
  return core.memoryRank(words,rows,follow).map(({index,score})=>({
    n:rows[index].n,score,type:rows[index].kind
  }));
};`;
};
