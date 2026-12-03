'use strict';
// Requests plugin ↔ GitHub issues. Teammates write an issue in the repository; the main hub polls it and files the
// issue as a request (R<n>), adds later comments as notes, and reports status changes back as an issue comment
// (closing the issue on done/dropped, reopening it on reopen).
//
//   config requests.github: "owner/repo" | { repo, label?: "request", authors?: "collaborators" | "all", every?: 300, user? }
//   - authors "collaborators" (default): only issues and comments from the owner, members and collaborators.
//     A public repository lets anyone open an issue; those are not turned into agent prompts.
//   - label: only issues carrying this label.
//   - token: CCD_GITHUB_TOKEN | GITHUB_TOKEN | secrets/github-token.txt | `gh auth token` | git credential for the
//     repo owner's login (or config user: "login" when your login differs, e.g. a collaborator's hub).
//     Reading a public repo works without one; comments, close and reopen need it.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const MARK = '<!-- ach-requests -->';
const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const STATUS_KO = { open: '대기', doing: '진행 중', done: '완료', blocked: '막힘 (확인 필요)', dropped: '취소' };

function typeFromLabels(labels) {
  const n = labels.map((l) => String(l.name || l).toLowerCase());
  if (n.some((x) => /bug|버그|오류/.test(x))) return 'bug';
  if (n.some((x) => /connect|연결|network/.test(x))) return 'connection';
  if (n.some((x) => /enhancement|feature|기능/.test(x))) return 'feature';
  return 'other';
}

module.exports = function githubSync({ conf, api, store, fetcher = globalThis.fetch }) {
  const cfg = typeof conf === 'string' ? { repo: conf } : { ...conf };
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo || '')) return null;
  const every = Math.max(60, Number(cfg.every) || 300) * 1000;
  const anyone = cfg.authors === 'all';
  const log = (...a) => { try { api.log?.('[requests/github]', ...a); } catch {} };

  let token = null, tokenAt = 0;
  const run = (cmd, args, input) => new Promise((ok) => {
    const c = execFile(cmd, args, { windowsHide: true, timeout: 8000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } },
      (err, out) => ok(err ? '' : String(out)));
    if (input) c.stdin.end(input);
  });
  async function githubToken() {
    if (token !== null && (token || Date.now() - tokenAt < 600e3)) return token;   // retry a missing token every 10 min
    let t = process.env.CCD_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '';
    if (!t && api.secretsDir) { try { t = fs.readFileSync(path.join(api.secretsDir, 'github-token.txt'), 'utf8').trim(); } catch {} }
    if (!t) t = (await run('gh', ['auth', 'token'])).trim();
    // git credential: ask for the repository owner's login first — with several GitHub logins stored, Git Credential
    // Manager otherwise waits on an account picker nobody sees
    const fill = async (user) => (/^password=(.+)$/m.exec(await run('git', ['credential', 'fill'], `protocol=https\nhost=github.com\n${user ? `username=${user}\n` : ''}\n`)) || [])[1]?.trim() || '';
    if (!t) t = await fill(cfg.repo.split('/')[0]);
    if (!t && cfg.user) t = await fill(cfg.user);
    token = t; tokenAt = Date.now();
    return t;
  }
  async function gh(method, p, body) {
    const t = await githubToken();
    const r = await fetcher(`https://api.github.com/repos/${cfg.repo}${p}`, {
      method,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'agent-cli-hub-requests', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`GitHub ${method} ${p}: ${r.status}`);
    return r.status === 204 ? null : r.json();
  }

  const state = () => { const db = store.db(); db.github = db.github || {}; return db.github; };
  const byNumber = (n) => store.db().items.find((x) => x.gh && x.gh.repo === cfg.repo && x.gh.number === n);
  const allowed = (o) => anyone || TRUSTED.includes(o.author_association);
  const labelled = (i) => !cfg.label || (i.labels || []).some((l) => String(l.name || l).toLowerCase() === String(cfg.label).toLowerCase());

  let busy = null;
  const pending = new Set();                 // issue numbers whose status report is in flight
  async function poll() {
    if (busy) return busy;
    busy = (async () => {
      const since = state().since;
      const q = since ? `state=all&since=${encodeURIComponent(since)}` : 'state=open';
      let newest = since || '';
      const changed = [];
      try {
        for (let page = 1; page <= 5; page++) {
          const list = await gh('GET', `/issues?${q}&sort=updated&direction=asc&per_page=100&page=${page}`);
          for (const i of list) {
            if (i.updated_at > newest) newest = i.updated_at;
            if (i.pull_request) continue;
            const it = byNumber(i.number);
            if (!it) {
              if (i.state !== 'open' || !allowed(i) || !labelled(i)) continue;
              const text = `${(i.body || '').trim() || i.title}\n\n(GitHub ${cfg.repo}#${i.number} · @${i.user?.login} · ${i.html_url})`;
              const x = store.add({ type: typeFromLabels(i.labels || []), title: i.title, text, source: `github#${i.number} @${i.user?.login || '?'}`,
                gh: { repo: cfg.repo, number: i.number, url: i.html_url, by: i.user?.login || null, state: 'open' } });
              changed.push(x.id);
              continue;
            }
            // closed / reopened on GitHub: act only on a change of the issue's state since we last saw it
            // (gh.state is also set when the hub itself closes or reopens it; skip while our own report is in flight)
            if (pending.has(i.number) || i.state === (it.gh.state || 'open')) continue;
            it.gh.state = i.state;
            if (i.state === 'closed' && !['done', 'dropped'].includes(it.status)) {
              store.mark(it, i.state_reason === 'not_planned' ? 'dropped' : 'done', 'GitHub에서 닫힘');
              changed.push(it.id);
            } else if (i.state === 'open' && ['done', 'dropped'].includes(it.status)) {
              store.mark(it, 'open', 'GitHub에서 다시 열림');
              changed.push(it.id);
            }
          }
          if (list.length < 100) break;
        }
        // later comments on tracked issues become notes (not our own status comments)
        if (since) {
          for (let page = 1; page <= 5; page++) {
            const list = await gh('GET', `/issues/comments?since=${encodeURIComponent(since)}&sort=updated&direction=asc&per_page=100&page=${page}`);
            for (const c of list) {
              const n = Number(/\/issues\/(\d+)$/.exec(c.issue_url || '')?.[1]);
              const it = n && byNumber(n);
              if (!it || (c.body || '').includes(MARK) || !allowed(c)) continue;
              it.gh.seen = it.gh.seen || [];
              if (it.gh.seen.includes(c.id)) continue;
              it.gh.seen = [...it.gh.seen, c.id].slice(-50);
              store.mark(it, null, `${(c.body || '').trim()}`, `@${c.user?.login || '?'} (GitHub)`);
              changed.push(it.id);
            }
            if (list.length < 100) break;
          }
        }
        Object.assign(state(), { since: newest || new Date().toISOString(), lastPoll: new Date().toISOString(), error: undefined });
      } catch (e) {
        state().error = e.message;
        log(e.message);
      }
      store.save();
      return { changed, error: state().error || null };
    })().finally(() => { busy = null; });
    return busy;
  }

  // our status change → a comment on the issue; done/dropped close it, reopen opens it again
  async function report(it, status, text) {
    if (!it.gh || it.gh.repo !== cfg.repo || !status) return;
    const { id } = it;
    const n = it.gh.number;
    let ghState = null, error = null;
    pending.add(n);
    try {
      const body = `${MARK}\n**관제 ${id}: ${STATUS_KO[status] || status}**${text ? `\n\n${text}` : ''}`;
      await gh('POST', `/issues/${n}/comments`, { body });
      if (status === 'done' || status === 'dropped') {
        await gh('PATCH', `/issues/${n}`, { state: 'closed', state_reason: status === 'done' ? 'completed' : 'not_planned' });
        ghState = 'closed';
      } else if (status === 'open' && it.gh.state === 'closed') {
        await gh('PATCH', `/issues/${n}`, { state: 'open' });
        ghState = 'open';
      }
    } catch (e) {
      error = e.message;
      log(id, e.message);
    }
    pending.delete(n);
    const cur = store.find(id);             // the store may have been reloaded meanwhile
    if (!cur || !cur.gh) return;
    if (ghState) cur.gh.state = ghState;
    if (error) cur.gh.error = error; else delete cur.gh.error;
    store.save();
  }

  let timer = null;
  return {
    repo: cfg.repo,
    poll,
    report,
    info: () => ({ repo: cfg.repo, lastPoll: state().lastPoll || null, error: state().error || null, label: cfg.label || null }),
    start() { if (timer) return; setTimeout(() => poll(), 5000).unref?.(); timer = setInterval(() => poll(), every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
};
module.exports.MARK = MARK;
