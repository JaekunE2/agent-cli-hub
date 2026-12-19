'use strict';
// ccd requests … (alias ccd req): the text-only request inbox of the hub. ctx = the helpers ccd.js shares (see plugins.js).
module.exports = function cli(ctx) {
  const { api, die, flags, pos } = ctx;
  const R = '/api/plugins/requests';
  const me = () => flags.by || (process.env.ACH_TERM_ID ? `t:${process.env.ACH_TERM_ID}` : 'cli');
  const ICON = { open: '○', doing: '◐', done: '●', blocked: '⛔', dropped: '✕' };
  const day = (s) => (s ? new Date(s).toLocaleString('sv-SE').slice(5, 16) : '');
  async function call(p, body) {
    const r = await api(p, body);
    if (r && r.error) die(r.error);
    return r;
  }
  async function readText(from) {
    let text = pos.slice(from).join(' ');
    if (!process.stdin.isTTY && !text) { const c = []; for await (const x of process.stdin) c.push(x); text = Buffer.concat(c).toString('utf8'); }
    return text.trim();
  }
  const line = (x) => `${ICON[x.status] || '?'} ${x.id.padEnd(5)} ${x.type.padEnd(10)} ${x.status.padEnd(7)} ${day(x.updatedAt)}  ${x.title}${x.owner && x.status === 'doing' ? `  [${x.owner}]` : ''}`;
  const status = (id, st, text) => call(`${R}/update`, { id, status: st, note: text, by: me() }).then((r) => console.log(`${r.item.id} → ${r.item.status}`));

  async function requests() {
    const sub = pos[1] || 'ls';
    const id = pos[2];
    if (sub === 'ls' || sub === 'list') {
      const st = flags.all ? '' : String(flags.status || 'open,doing,blocked');
      const r = await call(`${R}${st ? `?status=${encodeURIComponent(st)}` : ''}`);
      if (flags.json) return console.log(JSON.stringify(r.items, null, 1));
      const gh = r.github ? `\nGitHub ${r.github.repo}: ${r.github.error ? `error — ${r.github.error}` : `checked ${day(r.github.lastPoll) || 'not yet'}`}` : '';
      if (!r.items.length) return console.log((st ? `no ${st} requests (ccd requests ls --all)` : 'no requests yet — ccd requests add "text"') + gh);
      return console.log(r.items.map(line).join('\n') + gh);
    }
    if (sub === 'add') {
      const text = await readText(2);
      if (!text) die('usage: ccd requests add "what is wrong / what you want" [--type bug|connection|feature|other] [--title T]   (stdin works too)');
      const r = await call(`${R}/add`, { text, type: flags.type || 'other', title: flags.title, source: flags.source || me() });
      return console.log(`${r.item.id} added (${r.item.type}): ${r.item.title}`);
    }
    if (sub === 'sync') {
      const r = await call(`${R}/sync`, {});
      return console.log(r.error ? `GitHub ${r.github.repo}: ${r.error}` : `GitHub ${r.github.repo}: ${r.changed.length ? `updated ${[...new Set(r.changed)].join(', ')}` : 'nothing new'}`);
    }
    if (!id && sub !== 'next') die(`usage: ccd requests ${sub} <id>`);
    if (sub === 'show') {
      const r = await call(`${R}/show/${encodeURIComponent(id)}`);
      const x = r.item;
      if (flags.json) return console.log(JSON.stringify(x, null, 1));
      return console.log(`${line(x)}\nsource ${x.source} · created ${day(x.createdAt)}\n\n${x.text}\n${(x.notes || []).map((n) => `\n- ${day(n.at)} ${n.by}${n.status ? ` [${n.status}]` : ''}${n.text ? `: ${n.text}` : ''}`).join('')}`);
    }
    if (sub === 'next') {
      const r = await call(`${R}?status=open`);
      const x = r.items[r.items.length - 1];          // list is newest first
      if (!x) return console.log('no open requests');
      const p = await call(`${R}/prompt/${x.id}`);
      return console.log(p.prompt);
    }
    if (sub === 'claim') return status(id, 'doing', await readText(3) || undefined);
    if (sub === 'note') { const t = await readText(3); if (!t) die('usage: ccd requests note <id> "text"'); return call(`${R}/update`, { id, note: t, by: me() }).then(() => console.log(`${id} noted`)); }
    if (sub === 'done') return status(id, 'done', await readText(3) || undefined);
    if (sub === 'block') return status(id, 'blocked', await readText(3) || undefined);
    if (sub === 'drop') return status(id, 'dropped', await readText(3) || undefined);
    if (sub === 'reopen') return status(id, 'open', await readText(3) || undefined);
    if (sub === 'prompt') return console.log((await call(`${R}/prompt/${encodeURIComponent(id)}`)).prompt);
    if (sub === 'dispatch') {
      const r = await call(`${R}/dispatch`, { id, to: flags.to, agent: flags.agent, cwd: flags.cwd });
      return console.log(r.sent ? `${r.item.id} → ${r.target} (sent)` : `${r.item.id}: opened ${r.target} but it is asking something; nothing sent (ccd read ${r.target})`);
    }
    die('usage: ccd requests [ls|add|show|next|claim|note|done|block|drop|reopen|prompt|dispatch|sync]');
  }
  return { commands: { requests, req: requests } };
};
