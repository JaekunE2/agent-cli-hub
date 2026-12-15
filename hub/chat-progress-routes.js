'use strict';

module.exports = progress => async (p,url,req,res,body,send) => {
  if (p !== '/api/chat-progress') return false;
  res.setHeader?.('Cache-Control','no-store');
  if (!['GET','POST'].includes(req.method)) {
    send(res,405,{error:'허용하지 않는 요청입니다.'});
    return true;
  }
  const input = req.method === 'POST' ? await body(req) : Object.fromEntries(url.searchParams);
  const enabled = req.method === 'POST' ? input?.enabled : undefined;
  if (req.method === 'POST' && typeof enabled !== 'boolean') {
    send(res,400,{error:'SMART 설정을 확인하세요.'});
    return true;
  }
  try {
    const data = progress.view(input,enabled);
    if (!data.available && req.method === 'POST') send(res,409,{error:'일반 세션에서 다시 시도하세요.'});
    else send(res,200,data);
  } catch (error) {
    if(error.code==='SMART_LIMIT')send(res,409,{error:error.message});
    else send(res,500,{error:'진행률 설정을 저장하지 못했습니다.'});
  }
  return true;
};
