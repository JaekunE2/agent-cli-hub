'use strict';
const a=require('node:assert/strict');
module.exports=async(tab,prefix)=>{
  const result=await tab.evaluate(async base=>{
    await api('/api/gpu');
    const original=window.fetch;
    let calls=0;
    try{
      window.fetch=async (input,opts)=>{
        if([base+'api/gpu','/api/gpu'].includes(new URL(input.url||input,location.href).pathname)){
          calls++;
          if(calls===1)return new Response('lost relay',{status:504});
        }
        return original(input,opts);
      };
      const [x,y]=await Promise.all([api('/api/gpu',{requireOk:true}),api('/api/gpu')]);
      const recovered=calls===2&&Array.isArray(x.gpus)&&y.gpus.length===x.gpus.length;
      calls=0;
      window.fetch=async(input,opts)=>{
        if(![base+'api/gpu','/api/gpu'].includes(new URL(input.url||input,location.href).pathname))return original(input,opts);
        calls++;return new Response('',{status:403});
      };
      const denied=await api('/api/gpu').then(()=>0,e=>e.status);
      return {recovered,denied,calls};
    }finally{window.fetch=original}
  },prefix);
  a.deepEqual(result,{recovered:true,denied:403,calls:1});
  console.log('PASS interrupted GPU read retries once, coalesces and respects denied access');
};
