'use strict';
const fixture = require('./browser-fixture');

module.exports = async function sessionFixture(options) {
  const term = { id:'2', sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002', agent:'codex',
    title:'Active', status:'busy', startedAt:1000, exited:null, cwd:'D:\\demo' };
  const other = { ...term, id:'1', sessionId:term.sessionId.slice(0,-1)+'1', title:'Other', status:'idle' };
  const ts = '2026-12-12T05:07:08Z';
  const messages = [
    {role:'user', text:'요청\n'.repeat(60), ts:'2026-12-12T05:00:00Z'},
    ...Array(12).fill({role:'assistant', text:'⚙ exec check.py'}),
    {role:'assistant', text:'오디오 파일을 확인했습니다. '.repeat(8), ts},
    ...Array(9).fill({role:'assistant', text:'⚙ exec check.py'})
  ];
  const data = { messages, rev:1, line:'Working', checkpoints:[{id:'one', createdAt:ts}] };
  const app = await fixture({list:()=>[], hidden:()=>new Set()}, async (url, req, res) => {
    const send = body => {
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(body));
      return true;
    };
    if (data.sidechat && url.pathname.startsWith('/api/transcript/sidechat')) return data.sidechat(url,req,res,send);
    const id = url.searchParams.get('id');
    switch (url.pathname) {
      case '/api/overview': return send({terms:[term, other], consoles:[], live:[]});
      case '/api/events':
        if (!data.events) return false;
        data.events.connect(req, res);
        return true;
      case '/api/transcript': {
        if (id === other.sessionId) return send({messages:[{role:'user', text:'other'}]});
        await data.live;
        const limit = Number(url.searchParams.get('limit')) || 120;
        const at = Number(url.searchParams.get('at') ?? -1);
        const base = Math.max(0, at >= 0 ? at - 40 : messages.length - limit);
        const end = at >= 0 ? at + 40 : messages.length;
        return send({cwd:term.cwd, messages:messages.slice(base,end), base, rev:data.rev, total:messages.length});
      }
      case '/api/term/read':
        if (id === other.id) return send({ok:true, status:'idle', lines:[]});
        await data.live;
        return send({ok:true, status:'busy', turnActive:true, lines:[data.line]});
      case '/api/git/review':
        await data.git;
        return send({ok:true, files:[], checkpoints:data.checkpoints});
      case '/api/artifacts': return send({items:data.items || []});
    }
  }, options);
  return {app, data};
};
