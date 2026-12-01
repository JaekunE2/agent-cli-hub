"""Move old, idle experiment data to the team NAS (dNAS) to free local disk space.

Usage:
  nas_archive.py plan    --config cfg.json             what would move (JSON on stdout, nothing changes)
  nas_archive.py run     --config cfg.json             copy -> verify (sha256 of both copies) -> delete local
  nas_archive.py restore --config cfg.json <folder>    copy archived files under <folder> back from the NAS
  nas_archive.py status  --config cfg.json             drives, free space, archived totals

Config (hubCleanup.nasArchive in hub config.json):
  dest            NAS root (UNC) or a list of them (first reachable wins), files land at <dest>\\<Drive>\\<path> (same layout as `ccd nas push`)
  roots           folders whose direct subfolders are the units that move (one experiment / dataset each)
  drives          { "K": {"low_gb": 60, "target_gb": 200}, ... }  act only when free < low_gb, stop at target_gb
  min_idle_days   a unit moves only when nothing in it changed for this many days (default 90)
  min_file_mb     smaller files stay local (default 1)
  keep_ext        extensions that always stay local (code, configs, documents)
  protect         fnmatch patterns (lowercase) never touched; hard_protect: paths never touched
  steady          true: move every idle unit on the listed drives, not only when a drive is below low_gb
                  (target_gb still stops a drive once that much is free; omit it to keep going)
  yield_mb_s      pause while other network traffic is above this many MB/s (default 2; 0 = never pause)
  max_wait_min    give up the run (resume next time) after waiting this long for a quiet network (default 20)
  max_gb_per_run  stop a run after moving this much (default 400)
  max_hours       stop a run after this long (default 6)
  state_dir       where manifest.jsonl / last.json / report.md go

A file is deleted locally only after its NAS copy was read back and hashed equal to the local file.
Every moved file is a line in manifest.jsonl, and each unit gets a _NAS보관.txt note listing where its files went.
"""
import os, sys, json, time, hashlib, fnmatch, shutil, argparse, stat

CHUNK = 8 << 20
NOTE = '_NAS보관.txt'
DEFAULT_KEEP = ['.py', '.ipynb', '.js', '.ts', '.sh', '.bat', '.ps1', '.md', '.txt', '.json', '.yaml', '.yml', '.toml', '.cfg', '.ini',
                '.tex', '.bib', '.hwp', '.hwpx', '.docx', '.xlsx', '.pptx', '.pdf', '.csv']


def load(path):
    with open(path, encoding='utf-8') as f:
        c = json.load(f)
    c.setdefault('min_idle_days', 90)
    c.setdefault('min_file_mb', 1)
    c.setdefault('keep_ext', DEFAULT_KEEP)
    c.setdefault('protect', [])
    c.setdefault('hard_protect', [])
    c.setdefault('max_gb_per_run', 400)
    c.setdefault('max_hours', 6)
    c.setdefault('drives', {})
    c.setdefault('steady', False)
    c.setdefault('yield_mb_s', 2)
    c.setdefault('max_wait_min', 20)
    c['keep_ext'] = [e.lower() for e in c['keep_ext']]
    # dest may list several places (e.g. the mirror share, then the home share): the first one reachable is used
    cands = c['dest'] if isinstance(c['dest'], list) else [c['dest']]
    c['dest'] = next((d for d in cands if os.path.isdir(d)), cands[0])
    os.makedirs(c['state_dir'], exist_ok=True)
    return c


def free_gb(drive):
    try:
        return shutil.disk_usage(f'{drive}:\\').free / 2**30
    except OSError:
        return None


def protected(c, p):
    lp = p.lower()
    if any(lp.startswith(h.lower().rstrip('\\') + '\\') or lp == h.lower().rstrip('\\') for h in c['hard_protect']):
        return True
    return any(fnmatch.fnmatch(lp, pat.lower()) for pat in c['protect'])


def is_link(entry):
    try:
        if entry.is_symlink():
            return True
        return bool(getattr(entry.stat(follow_symlinks=False), 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)
    except OSError:
        return True


def files_of(top):
    """(path, size, mtime) for every regular file below top, not following junctions/symlinks."""
    stack = [top]
    while stack:
        d = stack.pop()
        try:
            it = os.scandir(d)
        except OSError:
            continue
        with it:
            for e in it:
                if is_link(e):
                    continue
                try:
                    if e.is_dir(follow_symlinks=False):
                        stack.append(e.path)
                    else:
                        st = e.stat(follow_symlinks=False)
                        yield e.path, st.st_size, st.st_mtime
                except OSError:
                    pass


def dest_of(c, p):
    drive, rest = p[0].upper(), p[3:]
    return os.path.join(c['dest'], drive, rest)


def units(c):
    """Candidate units: direct subfolders of each root on a drive that is low on space, idle long enough."""
    now = time.time()
    idle = c['min_idle_days'] * 86400
    min_bytes = c['min_file_mb'] * 2**20
    low = {d.upper(): v for d, v in c['drives'].items()
           if (free_gb(d) or 1e9) < (v.get('target_gb', 1e9) if c['steady'] else v.get('low_gb', 0))}
    out = []
    roots = [os.path.normcase(os.path.abspath(r)) for r in c.get('roots', [])]

    def keep(p, size, ext):
        return size < min_bytes or ext in c['keep_ext'] or os.path.basename(p) == NOTE or protected(c, p)

    for root in c.get('roots', []):
        drive = root[0].upper()
        if drive not in low or not os.path.isdir(root) or protected(c, root):
            continue
        try:
            entries = [e for e in os.scandir(root) if not is_link(e)]
        except OSError:
            continue
        # loose files right in the root: each one moves on its own age
        loose, loose_b, loose_new = [], 0, 0
        for e in entries:
            try:
                if not e.is_file(follow_symlinks=False):
                    continue
                st = e.stat(follow_symlinks=False)
            except OSError:
                continue
            if st.st_mtime > now - idle or keep(e.path, st.st_size, os.path.splitext(e.name)[1].lower()):
                continue
            loose.append((e.path, st.st_size, st.st_mtime)); loose_b += st.st_size; loose_new = max(loose_new, st.st_mtime)
        if loose:
            out.append({'unit': root, 'loose': True, 'drive': drive, 'newest': loose_new, 'move_bytes': loose_b, 'keep_bytes': 0,
                        'files': len(loose), 'list': loose})
        for e in entries:
            if not e.is_dir(follow_symlinks=False) or protected(c, e.path):
                continue
            me = os.path.normcase(os.path.abspath(e.path))
            if any(r != me and r.startswith(me + os.sep) for r in roots) or me in roots:
                continue                          # another root lives inside: its own subfolders are the units
            newest, move, keep_b, move_b = 0, [], 0, 0
            for p, size, mt in files_of(e.path):
                newest = max(newest, mt)
                if newest > now - idle:
                    break
                if keep(p, size, os.path.splitext(p)[1].lower()):
                    keep_b += size
                else:
                    move.append((p, size, mt)); move_b += size
            if newest > now - idle or not move:
                continue
            out.append({'unit': e.path, 'drive': drive, 'newest': newest, 'move_bytes': move_b, 'keep_bytes': keep_b,
                        'files': len(move), 'list': move})
    out.sort(key=lambda u: u['newest'])          # oldest first
    return out, low


def units_cached(c, fresh=False):
    """units(), reusing the last walk for scan_cache_hours (default 12): walking a full HDD every half hour is not free.
    Files are stat'ed again right before they move, so a stale entry only means a file is skipped, never a wrong delete."""
    f = os.path.join(c['state_dir'], 'units-cache.json')
    key = json.dumps([c.get('roots'), c.get('min_idle_days'), c.get('min_file_mb'), c.get('keep_ext'), c.get('protect'), c.get('hard_protect')], sort_keys=True)
    low = {d.upper(): v for d, v in c['drives'].items()
           if (free_gb(d) or 1e9) < (v.get('target_gb', 1e9) if c['steady'] else v.get('low_gb', 0))}
    if not fresh:
        try:
            with open(f, encoding='utf-8') as fh:
                cache = json.load(fh)
            if cache['key'] == key and time.time() - cache['at'] < c.get('scan_cache_hours', 12) * 3600 and set(cache['drives']) >= set(low):
                return [u for u in cache['units'] if u['drive'] in low and any(os.path.exists(p) for p, _, _ in u['list'][:3])], low
        except (OSError, ValueError, KeyError):
            pass
    out, low = units(c)
    try:
        with open(f, 'w', encoding='utf-8') as fh:
            json.dump({'key': key, 'at': time.time(), 'drives': sorted(low), 'units': out}, fh, ensure_ascii=False)
    except OSError:
        pass
    return out, low


def pick(c, cands, low):
    """Take units oldest-first per drive until that drive would reach its target free space."""
    need = {d: max(0.0, v.get('target_gb', 1e9 if c['steady'] else v.get('low_gb', 0)) - (free_gb(d) or 0)) * 2**30 for d, v in low.items()}
    budget = c['max_gb_per_run'] * 2**30
    chosen = []
    for u in cands:
        if need.get(u['drive'], 0) <= 0 or budget <= 0:
            continue
        chosen.append(u)
        need[u['drive']] -= u['move_bytes']
        budget -= u['move_bytes']
    return chosen


class Net:
    """Other traffic on this PC = all NIC bytes minus what this run moved. Wait while it is busy."""
    def __init__(self, c):
        self.limit = c['yield_mb_s'] * 2**20
        self.max_wait = c['max_wait_min'] * 60
        self.ours = 0
        self.mark = self._sample()

    def _sample(self):
        try:
            import psutil
            n = psutil.net_io_counters()
            return time.time(), n.bytes_sent + n.bytes_recv, self.ours
        except Exception:
            return None

    def add(self, n):
        self.ours += n

    def other_rate(self):
        now = self._sample()
        if not now or not self.mark:
            return 0.0
        dt = now[0] - self.mark[0]
        if dt < 5:
            return None                     # too soon to tell
        rate = max(0.0, (now[1] - self.mark[1]) - (now[2] - self.mark[2])) / dt
        self.mark = now
        return rate

    def wait_quiet(self):
        """True when the network is quiet enough to go on; False when it stayed busy too long."""
        if self.limit <= 0:
            return True
        r = self.other_rate()
        if r is None or r < self.limit:
            return True
        t0 = time.time()
        while time.time() - t0 < self.max_wait:
            time.sleep(30)
            self.mark = self._sample()
            time.sleep(10)
            r = self.other_rate()
            if r is not None and r < self.limit:
                return True
        return False


def sha_copy(src, dst, net=None):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + '.part'
    h = hashlib.sha256()
    with open(src, 'rb') as fi, open(tmp, 'wb') as fo:
        while True:
            b = fi.read(CHUNK)
            if not b:
                break
            h.update(b); fo.write(b)
            if net:
                net.add(len(b))
                if not net.wait_quiet():
                    raise TimeoutError('network busy')
    shutil.copystat(src, tmp)
    os.replace(tmp, dst)
    return h.hexdigest()


def sha_file(p, net=None):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        while True:
            b = f.read(CHUNK)
            if not b:
                break
            h.update(b)
            if net:
                net.add(len(b))
    return h.hexdigest()


def gb(n):
    return f'{n / 2**30:.1f} GB'


def write_note(unit, moved, c):
    p = os.path.join(unit, NOTE)
    lines = []
    if os.path.exists(p):
        with open(p, encoding='utf-8') as f:
            lines = f.read().rstrip('\n').split('\n')
    if not lines:
        lines = [f'이 폴더의 큰 데이터 파일은 용량 확보를 위해 델타 NAS로 옮겼습니다.',
                 f'NAS 위치: {dest_of(c, unit)}',
                 f'되돌리기: ccd cleanup restore "{unit}"  (또는 위 NAS 폴더에서 복사)', '', '옮긴 파일:']
    lines += [f'{time.strftime("%Y-%m-%d")}  {gb(s):>9}  {os.path.relpath(p, unit)}' for p, s in moved]
    with open(p, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')


def run(c, dry=False):
    t0 = time.time()
    if not dry and not os.path.isdir(c['dest']):
        return {'ok': False, 'error': f'NAS에 접속할 수 없습니다: {c["dest"]} (탐색기에서 NAS 로그인 필요)'}
    cands, low = units_cached(c, fresh=dry)
    chosen = pick(c, cands, low)
    res = {'ok': True, 'dry': dry, 'at': time.strftime('%Y-%m-%dT%H:%M:%S'), 'low_drives': {d: round(free_gb(d) or 0, 1) for d in low},
           'units': [{k: v for k, v in u.items() if k != 'list'} for u in chosen], 'moved_bytes': 0, 'moved_files': 0,
           'failed': [], 'stopped': None}
    if dry:
        res['plan_bytes'] = sum(u['move_bytes'] for u in chosen)
        return res
    man = open(os.path.join(c['state_dir'], 'manifest.jsonl'), 'a', encoding='utf-8')
    budget = c['max_gb_per_run'] * 2**30
    net = Net(c)
    for u in chosen:
        moved = []
        for p, size, mt in u['list']:
            if time.time() - t0 > c['max_hours'] * 3600:
                res['stopped'] = 'time'; break
            if res['moved_bytes'] >= budget:
                res['stopped'] = 'budget'; break
            d = dest_of(c, p)
            try:
                st = os.stat(p)
                if st.st_mtime != mt or st.st_size != size:
                    continue                      # changed since the scan: leave it
                if not net.wait_quiet():
                    res['stopped'] = 'network'; break
                try:
                    h1 = sha_copy(p, d, net)
                except TimeoutError:
                    try: os.remove(d + '.part')
                    except OSError: pass
                    res['stopped'] = 'network'; break
                h2 = sha_file(d, net)
                if h1 != h2 or os.path.getsize(d) != size:
                    res['failed'].append({'path': p, 'error': 'NAS 사본 검증 불일치'}); continue
                os.remove(p)
                man.write(json.dumps({'src': p, 'dest': d, 'size': size, 'mtime': mt, 'sha256': h1, 'at': time.time()}, ensure_ascii=False) + '\n')
                man.flush()
                moved.append((p, size))
                res['moved_bytes'] += size; res['moved_files'] += 1
            except OSError as e:
                res['failed'].append({'path': p, 'error': str(e)})
        if moved:
            write_note(u['unit'], moved, c)
        if res['stopped']:
            break
    man.close()
    res['free_after'] = {d: round(free_gb(d) or 0, 1) for d in low}
    res['seconds'] = round(time.time() - t0)
    return res


def restore(c, folder):
    folder = os.path.normcase(os.path.abspath(folder))
    out = {'restored': 0, 'bytes': 0, 'failed': []}
    mp = os.path.join(c['state_dir'], 'manifest.jsonl')
    if not os.path.exists(mp):
        return out
    with open(mp, encoding='utf-8') as f:
        rows = [json.loads(l) for l in f if l.strip()]
    for r in rows:
        src = os.path.normcase(r['src'])
        if not (src == folder or src.startswith(folder + os.sep)) or os.path.exists(r['src']):
            continue
        try:
            h = sha_copy(r['dest'], r['src'])
            if h != r['sha256']:
                out['failed'].append({'path': r['src'], 'error': 'hash mismatch'}); continue
            out['restored'] += 1; out['bytes'] += r['size']
        except OSError as e:
            out['failed'].append({'path': r['src'], 'error': str(e)})
    return out


def status(c):
    mp = os.path.join(c['state_dir'], 'manifest.jsonl')
    n = b = 0
    if os.path.exists(mp):
        with open(mp, encoding='utf-8') as f:
            for l in f:
                if l.strip():
                    n += 1; b += json.loads(l)['size']
    return {'dest_ok': os.path.isdir(c['dest']), 'dest': c['dest'],
            'drives': {d: {'free_gb': round(free_gb(d) or 0, 1), **v} for d, v in c['drives'].items()},
            'archived_files': n, 'archived_bytes': b}


def report_md(r):
    if not r.get('ok'):
        return f'# NAS 보관\n\n실행 못 함: {r.get("error")}\n'
    L = [f'# NAS 보관 {"계획" if r["dry"] else "결과"} ({r["at"]})', '']
    L.append('대상 드라이브: ' + (', '.join(f'{d}: {v} GB 남음' for d, v in r['low_drives'].items()) or '없음'))
    if not r['dry']:
        L.append(f'옮긴 양: {gb(r["moved_bytes"])} ({r["moved_files"]}개 파일), 걸린 시간 {r.get("seconds", 0) // 60}분')
        if r.get('free_after'):
            L.append('실행 후 여유: ' + ', '.join(f'{d}: {v} GB' for d, v in r['free_after'].items()))
        if r['stopped']:
            why = {'time': '시간 한도', 'budget': '한 번에 옮기는 양 한도', 'network': '다른 인터넷 사용이 계속 많음'}.get(r['stopped'], r['stopped'])
            L.append(f'중간에 멈춤: {why} (다음 실행에서 이어서)')
    else:
        L.append(f'옮길 양: {gb(r.get("plan_bytes", 0))}')
    L += ['', '| 폴더 | 마지막 변경 | 옮김 | 남김 |', '|---|---|---:|---:|']
    for u in r['units']:
        L.append(f'| `{u["unit"]}`{" (바로 아래 파일)" if u.get("loose") else ""} | {time.strftime("%Y-%m-%d", time.localtime(u["newest"]))} | {gb(u["move_bytes"])} | {gb(u["keep_bytes"])} |')
    if r.get('failed'):
        L += ['', f'실패 {len(r["failed"])}건 (로컬 파일은 그대로 둠):'] + [f'- `{f["path"]}`: {f["error"]}' for f in r['failed'][:20]]
    return '\n'.join(L) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['plan', 'run', 'restore', 'status'])
    ap.add_argument('folder', nargs='?')
    ap.add_argument('--config', required=True)
    a = ap.parse_args()
    c = load(a.config)
    if a.cmd == 'status':
        out = status(c)
    elif a.cmd == 'restore':
        out = restore(c, a.folder)
    else:
        out = run(c, dry=a.cmd == 'plan')
        out['report'] = report_md(out)
        with open(os.path.join(c['state_dir'], 'last-plan.json' if a.cmd == 'plan' else 'last-run.json'), 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
    sys.stdout.reconfigure(encoding='utf-8')
    print(json.dumps(out, ensure_ascii=False))


if __name__ == '__main__':
    main()
