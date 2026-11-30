"""Hub cleanup worker: find duplicates / old versions / caches / old files and move them through a 2-stage trash.

The hub plugin (server.js) drives it and asks for approvals; this script only does file work and prints JSON.

Trash, per drive (moves are fast renames):  <drive>:\\.hub-trash\\
  stage1\\<date>\\<original path>   restorable; after stage1_days → stage2
  stage2\\<date>\\...               deleted only by `purge`, which the hub runs after an approval
  manifest.jsonl                    every move (original path, trash path, reason, size)

    python cleanup.py scan    --config C --reports DIR            → report <DIR>/<date>.json + .md, prints a summary
    python cleanup.py move    --config C --report FILE --level safe|confirm   → items of that level to stage1
    python cleanup.py age     --config C                           → stage1 days past stage1_days → stage2; prints purge-due days
    python cleanup.py purge   --config C --root X:\\.hub-trash --days d1,d2   (only after approval)
    python cleanup.py status  --config C                           → trash contents per drive / stage / day
    python cleanup.py restore --config C --text T                  → entries whose original path contains T go back
    python cleanup.py preview --config C --root X:\\.hub-trash --days d1,d2 --reports DIR   → content report of a purge

Config (JSON): min_age_days, stage1_days, stage2_days, protect (globs), protect_ext (extensions never moved), hard_protect (path prefixes; ~/.claude is
always protected), artifact_stores (hub artifacts-store.json files: pinned outputs are never touched),
cluster_bytes ({"g": 1048576} for drives with big clusters), rules: [{name, type: duplicates|old_versions|old_files|dirs,
level: safe|confirm, roots | paths, min_mb, days, pattern, max_depth, children, why}].
"""
import argparse, fnmatch, hashlib, json, os, re, shutil, string, sys, time
from datetime import datetime, timedelta

ap = argparse.ArgumentParser()
ap.add_argument('cmd', choices=['scan', 'move', 'age', 'purge', 'status', 'restore', 'preview'])
ap.add_argument('--config', required=True)
ap.add_argument('--reports'); ap.add_argument('--report'); ap.add_argument('--level')
ap.add_argument('--root'); ap.add_argument('--days'); ap.add_argument('--text')
A = ap.parse_args()
CFG = json.load(open(A.config, encoding='utf-8'))
NOW = time.time()
DAY = 86400
TODAY = datetime.now().strftime('%Y-%m-%d')


def norm(p): return os.path.normcase(os.path.abspath(p))


HARD_PROTECT = [norm(os.path.expanduser(os.path.join('~', '.claude')))] + [norm(x) for x in CFG.get('hard_protect', [])]


def _pinned_outputs():
    out = set()
    for f in CFG.get('artifact_stores', []):
        try:
            for e in json.load(open(f, encoding='utf-8')).values():
                for x in e.get('pinned', []): out.add(norm(x['path']))
        except (OSError, ValueError):
            pass
    return out


PINNED = _pinned_outputs()


PROTECT_EXT = tuple(sorted({('.' + e.strip().lstrip('*').lstrip('.')).lower() for e in CFG.get('protect_ext', []) if e.strip().lstrip('*.')}))


def protected(p):
    n = norm(p)
    if n in PINNED or any(x.startswith(n + os.sep) for x in PINNED): return True  # a pinned file, or a folder holding one
    if any(n == x or n.startswith(x.rstrip(os.sep) + os.sep) for x in HARD_PROTECT): return True
    if os.sep + '.hub-trash' + os.sep in n + os.sep: return True
    if PROTECT_EXT and n.endswith(PROTECT_EXT) and not os.path.isdir(p): return True   # never-delete extensions
    return any(fnmatch.fnmatch(n, os.path.normcase(g)) for g in CFG.get('protect', []))


def holds_protected(d):
    """a folder candidate (backup folder, cache dir) is skipped as a whole if anything inside it is protected"""
    if not os.path.isdir(d): return False
    for r, ds, fs in os.walk(d):
        if protected(r): return True
        for f in fs:
            if protected(os.path.join(r, f)): return True
    return False


def old_enough(p, days):
    try: return NOW - os.path.getmtime(p) >= days * DAY
    except OSError: return False


def size_of(p):
    if os.path.isfile(p): return os.path.getsize(p)
    t = 0
    for r, _, fs in os.walk(p):
        for f in fs:
            try: t += os.path.getsize(os.path.join(r, f))
            except OSError: pass
    return t


def walk_files(root, max_depth=None):
    base = root.rstrip('\\/').count(os.sep)
    for r, ds, fs in os.walk(root):
        if protected(r): ds[:] = []; continue
        if max_depth is not None and r.count(os.sep) - base >= max_depth: ds[:] = []
        ds[:] = [d for d in ds if d not in ('.git', 'node_modules', '.hub-trash')]
        for f in fs: yield os.path.join(r, f)


def fhash(p, sample=False):
    h = hashlib.sha1(); s = os.path.getsize(p)
    with open(p, 'rb') as f:
        if sample:
            for off in (0, s // 2, max(0, s - (4 << 20))):
                f.seek(off); h.update(f.read(4 << 20))
        else:
            for b in iter(lambda: f.read(8 << 20), b''): h.update(b)
    return h.hexdigest()


# ---------------- scanners: each yields dict(path, reason, level, size) ----------------
def scan_duplicates(rule):
    by_size = {}
    for root in rule.get('roots', []):
        if not os.path.isdir(root): continue
        for p in walk_files(root):
            try: s = os.path.getsize(p)
            except OSError: continue
            if s >= rule.get('min_mb', 1) << 20 and old_enough(p, CFG.get('min_age_days', 3)) and not protected(p):
                by_size.setdefault(s, []).append(p)
    for s, ps in by_size.items():
        if len(ps) < 2: continue
        groups = {}
        for p in ps:
            try: groups.setdefault(fhash(p, sample=True), []).append(p)
            except OSError: pass
        for g in groups.values():
            if len(g) < 2: continue
            full = {}
            for p in g:
                try: full.setdefault(fhash(p), []).append(p)
                except OSError: pass
            for same in full.values():
                if len(same) < 2: continue
                keep = sorted(same, key=lambda x: (os.path.getmtime(x), len(x), x))[0]
                for p in same:
                    if p != keep:
                        yield {'path': p, 'reason': 'duplicate (kept: %s)' % keep, 'level': rule.get('level', 'safe'), 'size': s}


VERSION_RE = re.compile(r'(\.bak(\b|[-_].*)|\.orig$|\.old$)', re.I)


def scan_old_versions(rule):
    for root in rule.get('roots', []):
        if not os.path.isdir(root): continue
        for r, ds, fs in os.walk(root):
            if protected(r): ds[:] = []; continue
            ds[:] = [d for d in ds if d not in ('.git', 'node_modules', '.hub-trash')]
            for name in list(ds) + fs:
                p = os.path.join(r, name)
                is_backup_dir = name in ds and re.match(r'(backup|bak)[-_]?\d{6,}', name, re.I)
                if not (VERSION_RE.search(name) or is_backup_dir): continue
                if not old_enough(p, rule.get('days', 30)) or protected(p) or holds_protected(p): continue
                yield {'path': p, 'reason': 'old version / backup (%d days)' % rule.get('days', 30), 'level': rule.get('level', 'confirm'), 'size': size_of(p)}
                if name in ds: ds.remove(name)


def scan_old_files(rule):
    for root in rule.get('roots', []):
        if not os.path.isdir(root): continue
        pats = rule.get('pattern', '*')
        pats = [x.strip() for x in (pats if isinstance(pats, list) else str(pats).split(';')) if x.strip()] or ['*']
        for p in walk_files(root, rule.get('max_depth')):
            name = os.path.basename(p).lower()
            if any(fnmatch.fnmatch(name, x.lower()) for x in pats) and old_enough(p, rule['days']) and not protected(p):
                yield {'path': p, 'reason': rule.get('why', 'older than %d days' % rule['days']), 'level': rule.get('level', 'safe'), 'size': os.path.getsize(p)}


def scan_dirs(rule):
    for d in rule.get('paths', []):
        if not os.path.exists(d) or protected(d): continue
        for c in (os.listdir(d) if rule.get('children') else [None]):
            q = os.path.join(d, c) if c else d
            if old_enough(q, rule.get('days', 0)) and not protected(q) and not holds_protected(q):
                yield {'path': q, 'reason': rule.get('why', 'cache'), 'level': rule.get('level', 'safe'), 'size': size_of(q)}


SCANNERS = {'duplicates': scan_duplicates, 'old_versions': scan_old_versions, 'old_files': scan_old_files, 'dirs': scan_dirs}
CLUSTER = {k.lower(): int(v) for k, v in CFG.get('cluster_bytes', {}).items()}


def alloc(p, size):
    c = CLUSTER.get(os.path.splitdrive(norm(p))[0][:1].lower(), 4096)
    return -(-size // c) * c if os.path.isfile(p) else size


def gb(b): return '%.2f GB' % (b / 1e9)


def human(b):
    for unit, n in (('GB', 1e9), ('MB', 1e6), ('KB', 1e3)):
        if b >= n: return '%.1f %s' % (b / n, unit)
    return '%d B' % b


# ---------------- content report: what kind of data a batch holds, before it is moved or purged ----------------
CATS = [
    ('문서', '.pdf .doc .docx .hwp .hwpx .xls .xlsx .ppt .pptx .odt .rtf .txt .md .tex .bib'),
    ('이미지', '.jpg .jpeg .png .gif .bmp .tif .tiff .webp .heic .svg .psd .exr .hdr'),
    ('영상', '.mp4 .mov .avi .mkv .wmv .webm .m4v .insv .360'),
    ('오디오', '.wav .mp3 .m4a .flac .aac .ogg'),
    ('3D·점군', '.ply .obj .stl .fbx .glb .gltf .pcd .las .laz .e57 .usd .usda .usdc .usdz .blend .skp .step .stp .3mf .splat .fmlidar'),
    ('모델·체크포인트', '.pt .pth .ckpt .safetensors .onnx .engine .tflite .gguf'),
    ('데이터', '.csv .tsv .json .jsonl .npz .npy .parquet .h5 .hdf5 .mat .pkl .pickle .bin .tfrecord .db .sqlite .xml .yaml .yml'),
    ('코드', '.py .js .ts .tsx .jsx .cpp .cc .c .h .hpp .cs .java .go .rs .ipynb .sh .bat .ps1 .html .css'),
    ('압축', '.zip .7z .rar .tar .gz .tgz .bz2 .xz'),
    ('실행·설치', '.exe .msi .dll .so .whl .apk'),
    ('로그·임시', '.log .tmp .temp .dmp .cache .bak .old .orig'),
]
EXT_CAT = {e: c for c, exts in CATS for e in exts.split()}


def category(p):
    ext = os.path.splitext(p)[1].lower()
    if ext in EXT_CAT: return EXT_CAT[ext]
    if VERSION_RE.search(os.path.basename(p)): return '로그·임시'
    return '기타'


def expand(entries, cap=200000):
    """(shown path, real path, reason) for every file under each entry; folders are walked"""
    out = []
    for shown, real, reason in entries:
        if os.path.isdir(real):
            for r, _, fs in os.walk(real):
                for f in fs:
                    rp = os.path.join(r, f)
                    out.append((os.path.join(shown, os.path.relpath(rp, real)), rp, reason))
                    if len(out) >= cap: return out
        elif os.path.exists(real):
            out.append((shown, real, reason))
        if len(out) >= cap: return out
    return out


def describe(entries, base_of=None):
    files = []
    for shown, real, reason in expand(entries):
        try: st = os.stat(real)
        except OSError: continue
        files.append({'path': shown, 'size': st.st_size, 'mtime': st.st_mtime, 'reason': reason, 'cat': category(shown)})
    by_cat, by_ext, by_dir = {}, {}, {}
    for f in files:
        for d, k in ((by_cat, f['cat']), (by_ext, os.path.splitext(f['path'])[1].lower() or '(없음)')):
            x = d.setdefault(k, [0, 0]); x[0] += 1; x[1] += f['size']
        base = base_of(f['path']) if base_of else None
        rel = os.path.relpath(f['path'], base) if base else f['path']
        parts = rel.split(os.sep)[:-1][:2]
        k = os.path.join(base or '', *parts) if parts else (base or os.path.dirname(f['path']))
        x = by_dir.setdefault(k, [0, 0]); x[0] += 1; x[1] += f['size']
    top = lambda d, n: [{'key': k, 'count': v[0], 'bytes': v[1]} for k, v in sorted(d.items(), key=lambda kv: -kv[1][1])[:n]]
    samples = {}
    for f in sorted(files, key=lambda x: -x['size']):
        s = samples.setdefault(f['cat'], [])
        if len(s) < 5: s.append(os.path.basename(f['path']))
    ts = [f['mtime'] for f in files]
    return {
        'count': len(files), 'bytes': sum(f['size'] for f in files),
        'oldest': datetime.fromtimestamp(min(ts)).strftime('%Y-%m-%d') if ts else None,
        'newest': datetime.fromtimestamp(max(ts)).strftime('%Y-%m-%d') if ts else None,
        'categories': [{**c, 'samples': samples.get(c['key'], [])} for c in top(by_cat, 20)],
        'extensions': top(by_ext, 15), 'folders': top(by_dir, 15),
        'largest': [{k: f[k] for k in ('path', 'size', 'reason')} for f in sorted(files, key=lambda x: -x['size'])[:20]],
        'files': files,
    }


def brief(desc, n=4):
    """one line for an approval message: 문서 3개 1.2 GB · 이미지 …"""
    if not desc['count']: return '파일 없음'
    parts = ['%s %d개 %s' % (c['key'], c['count'], human(c['bytes'])) for c in desc['categories'][:n]]
    more = len(desc['categories']) - n
    return ' · '.join(parts) + (' 외 %d종' % more if more > 0 else '')


def report_md(title, intro, desc, limit=500):
    L = ['# ' + title, '', *intro, '',
         '## 요약', '',
         '- 파일 %d개, %s' % (desc['count'], human(desc['bytes'])),
         '- 수정 시각 범위: %s ~ %s' % (desc['oldest'] or '-', desc['newest'] or '-'), '',
         '## 어떤 데이터인가 (종류별)', '', '| 종류 | 파일 수 | 크기 | 예 (큰 순) |', '|---|---:|---:|---|']
    L += ['| %s | %d | %s | %s |' % (c['key'], c['count'], human(c['bytes']), ', '.join(c['samples']).replace('|', '\\|')) for c in desc['categories']]
    L += ['', '## 확장자별 (상위 15)', '', '| 확장자 | 파일 수 | 크기 |', '|---|---:|---:|']
    L += ['| %s | %d | %s |' % (e['key'], e['count'], human(e['bytes'])) for e in desc['extensions']]
    L += ['', '## 어디에 있던 데이터인가 (폴더별 상위 15)', '', '| 폴더 | 파일 수 | 크기 |', '|---|---:|---:|']
    L += ['| `%s` | %d | %s |' % (d['key'], d['count'], human(d['bytes'])) for d in desc['folders']]
    L += ['', '## 큰 파일 (상위 20)', '']
    L += ['- %s  `%s`  — %s' % (human(f['size']), f['path'], f['reason']) for f in desc['largest']]
    L += ['', '## 전체 목록%s' % (' (큰 순 %d개까지)' % limit if desc['count'] > limit else ''), '']
    L += ['- %s  %s  `%s`  — %s' % (human(f['size']), datetime.fromtimestamp(f['mtime']).strftime('%Y-%m-%d'), f['path'], f['reason'])
          for f in sorted(desc['files'], key=lambda x: -x['size'])[:limit]]
    return '\n'.join(L) + '\n'


def scan():
    items, seen = [], set()
    for rule in CFG.get('rules', []):
        for it in SCANNERS[rule['type']](rule):
            n = norm(it['path'])
            if n in seen: continue
            seen.add(n); it['rule'] = rule.get('name', rule['type']); it['size'] = alloc(it['path'], it['size']); items.append(it)
    return items


# ---------------- trash ----------------
def trash_root(p): return os.path.join(os.path.splitdrive(norm(p))[0] + os.sep, '.hub-trash')


def root_of(p): return os.path.splitdrive(os.path.abspath(p))[0] + os.sep


def log(root, rec):
    os.makedirs(root, exist_ok=True)
    with open(os.path.join(root, 'manifest.jsonl'), 'a', encoding='utf-8') as f: f.write(json.dumps(rec, ensure_ascii=False) + '\n')


def to_stage1(it):
    src = it['path']
    if not os.path.exists(src) or protected(src) or holds_protected(src): return 'skip'
    root = trash_root(src)
    rel = os.path.splitdrive(norm(src))[1].lstrip('\\/')
    dst = os.path.join(root, 'stage1', TODAY, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    try: os.replace(src, dst)
    except OSError:
        try: shutil.move(src, dst)
        except Exception as e2: return 'skip (%s)' % e2.__class__.__name__
    log(root, {'at': datetime.now().isoformat(timespec='seconds'), 'op': 'stage1', 'src': src, 'dst': dst, 'size': it['size'], 'reason': it['reason']})
    return 'moved'


def trash_roots():
    out = []
    for d in string.ascii_uppercase:
        r = '%s:\\.hub-trash' % d
        if os.path.isdir(r): out.append(r)
    return out


def days_in(d):
    return sorted(x for x in os.listdir(d) if re.match(r'^\d{4}-\d{2}-\d{2}$', x)) if os.path.isdir(d) else []


def out(obj): print(json.dumps(obj, ensure_ascii=False))


if A.cmd == 'scan':
    items = scan()
    os.makedirs(A.reports, exist_ok=True)
    json.dump(items, open(os.path.join(A.reports, TODAY + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    res = {'date': TODAY, 'report': os.path.join(A.reports, TODAY + '.json')}
    for lvl, title, intro in (
            ('safe', '정리 보고서 %s — 자동으로 휴지통에 옮길 항목' % TODAY, ['설정에 따라 묻지 않고 복구 가능한 휴지통(stage1)으로 옮깁니다. 정리 화면의 복구로 되돌릴 수 있습니다.']),
            ('confirm', '정리 보고서 %s — 승인 후 휴지통에 옮길 항목' % TODAY, ['승인하면 복구 가능한 휴지통(stage1)으로 옮깁니다. 거절하면 아무것도 옮기지 않습니다.'])):
        sel = [i for i in items if i['level'] == lvl]
        d = describe([(i['path'], i['path'], i['reason']) for i in sel], root_of)
        md = os.path.join(A.reports, '%s-%s.md' % (TODAY, lvl))
        if sel: open(md, 'w', encoding='utf-8').write(report_md(title, intro + ['규칙: ' + ', '.join(r.get('name', r['type']) for r in CFG.get('rules', []))], d))
        res[lvl] = {'count': len(sel), 'bytes': sum(i['size'] for i in sel), 'files': d['count'], 'brief': brief(d), 'reportMd': md if sel else None}
    out(res)
elif A.cmd == 'preview':
    # what a purge would delete: original paths, kinds of data, folders — written before the purge is even asked
    root = A.root
    if not root or norm(root) not in [norm(t) for t in trash_roots()]: sys.exit('bad --root')
    reasons = {}
    mf = os.path.join(root, 'manifest.jsonl')
    if os.path.exists(mf):
        for line in open(mf, encoding='utf-8'):
            try: r = json.loads(line)
            except ValueError: continue
            if r.get('op') == 'stage1':
                reasons[norm(r['dst'].replace(os.sep + 'stage1' + os.sep, os.sep + 'stage2' + os.sep, 1))] = (r.get('src', ''), r.get('reason', ''))
    folder = os.path.dirname(root.rstrip('\\/'))
    entries, days = [], [d for d in (A.days or '').split(',') if re.match(r'^\d{4}-\d{2}-\d{2}$', d)]
    for d in days:
        dd = os.path.join(root, 'stage2', d)
        for r, _, fs in os.walk(dd):
            for f in fs:
                p = os.path.join(r, f)
                q, hit = norm(p), None
                while len(q) > len(norm(dd)):
                    if q in reasons: hit = reasons[q]; break
                    q = os.path.dirname(q)
                # the original path from the manifest (case kept); a file inside a moved folder = that folder + the rest
                shown = (hit[0] + p[len(q):]) if hit and hit[0] else os.path.join(folder, os.path.relpath(p, dd))
                entries.append((shown, p, (hit[1] if hit else '') or '휴지통 %s' % d))
    desc = describe(entries, root_of)
    os.makedirs(A.reports, exist_ok=True)
    md = os.path.join(A.reports, 'purge-%s-%s.md' % (re.sub(r'[^\w.-]+', '_', folder).strip('_')[-60:], TODAY))
    open(md, 'w', encoding='utf-8').write(report_md(
        '완전삭제 전 보고서 %s — %s' % (TODAY, folder),
        ['승인하면 아래 파일이 **되돌릴 수 없게 삭제**됩니다 (휴지통 stage2: %s).' % ', '.join(days),
         '경로는 휴지통에 옮기기 전의 원래 위치입니다. 남겨야 할 것이 있으면 거절하고 정리 화면의 복구로 되돌리세요.'], desc))
    out({'root': root, 'days': days, 'count': desc['count'], 'bytes': desc['bytes'], 'brief': brief(desc), 'reportMd': md})
elif A.cmd == 'move':
    items = [i for i in json.load(open(A.report, encoding='utf-8')) if i['level'] == A.level]
    moved = [i for i in items if to_stage1(i) == 'moved']
    out({'level': A.level, 'moved': len(moved), 'bytes': sum(i['size'] for i in moved), 'skipped': len(items) - len(moved)})
elif A.cmd == 'age':
    s1d, s2d = CFG.get('stage1_days', 14), CFG.get('stage2_days', 7)
    aged, due = [], []
    for root in trash_roots():
        s1, s2 = os.path.join(root, 'stage1'), os.path.join(root, 'stage2')
        for day in days_in(s1):
            if datetime.strptime(day, '%Y-%m-%d') <= datetime.now() - timedelta(days=s1d):
                os.makedirs(s2, exist_ok=True); os.replace(os.path.join(s1, day), os.path.join(s2, day))
                log(root, {'at': datetime.now().isoformat(timespec='seconds'), 'op': 'stage2', 'day': day}); aged.append({'root': root, 'day': day})
        d = [x for x in days_in(s2) if datetime.strptime(x, '%Y-%m-%d') <= datetime.now() - timedelta(days=s1d + s2d)]
        if d: due.append({'root': root, 'days': d, 'bytes': sum(size_of(os.path.join(s2, x)) for x in d)})
    out({'aged': aged, 'purgeDue': due})
elif A.cmd == 'purge':
    root = A.root
    if not root or norm(root) not in [norm(t) for t in trash_roots()]: sys.exit('bad --root')
    done = []
    for d in (A.days or '').split(','):
        p = os.path.join(root, 'stage2', d)
        if re.match(r'^\d{4}-\d{2}-\d{2}$', d) and os.path.isdir(p):
            shutil.rmtree(p, ignore_errors=True); done.append(d)
            log(root, {'at': datetime.now().isoformat(timespec='seconds'), 'op': 'purged', 'day': d})
    out({'root': root, 'purged': done})
elif A.cmd == 'status':
    res = []
    for root in trash_roots():
        for st in ('stage1', 'stage2'):
            for day in days_in(os.path.join(root, st)):
                res.append({'root': root, 'stage': st, 'day': day, 'bytes': size_of(os.path.join(root, st, day))})
    out({'trash': res})
elif A.cmd == 'restore':
    n = []
    for root in trash_roots():
        mf = os.path.join(root, 'manifest.jsonl')
        if not os.path.exists(mf): continue
        for line in open(mf, encoding='utf-8'):
            r = json.loads(line)
            if r.get('op') != 'stage1' or (A.text or '').lower() not in r['src'].lower(): continue
            cand = [r['dst'], r['dst'].replace(os.sep + 'stage1' + os.sep, os.sep + 'stage2' + os.sep, 1)]
            src = next((c for c in cand if os.path.exists(c)), None)
            if src and not os.path.exists(r['src']):
                os.makedirs(os.path.dirname(r['src']), exist_ok=True); os.replace(src, r['src']); n.append(r['src'])
                log(root, {'at': datetime.now().isoformat(timespec='seconds'), 'op': 'restored', 'src': r['src']})
    out({'restored': n})
