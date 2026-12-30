'use strict';
module.exports=core=>{
  const cache=new core.RemoteRows();
  return (data,scope,fields,previous)=>{
    if(!previous||fields.some(k=>!Array.isArray(data[k])||data[k].length>2000))return data;
    const raw=fields.map(k=>data[k].map(row=>JSON.stringify(row)));
    const packed=cache.compare(scope,fields,raw,previous);
    if(!packed)return data;
    const {rowRevision,rowBase,indices}=JSON.parse(packed);
    const out={...data,rowRevision};
    if(rowBase){
      out.rowBase=rowBase;
      fields.forEach((k,i)=>{out[k]=data[k].map((row,j)=>indices[i][j]??row)});
    }
    return out;
  };
};
