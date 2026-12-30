"""Exercise the fixed remote payloads using only synthetic files and mocked processes."""
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import tempfile, io, sys, zipfile, json, re, ast

root = Path(__file__).parent / 'native-core/src/bin/hub-server/remote'
programs = {}
for f in [root/'ssh/python.rs', root/'jobs/transfer/rpc.rs', root/'jobs/transfer/storage/protocol.rs', *(root/'jobs/transfer/rpc').glob('*.rs')]:
    for key, body in re.findall(r'const (\w+):&str=r#"(.*?)"#;', f.read_text('utf-8'), re.S):
        ast.parse(body)
        programs[key] = body

def call(kind, data, extra=b''):
    source = io.BytesIO(json.dumps(data).encode()+b'\n'+extra)
    target = io.BytesIO()
    output = SimpleNamespace(buffer=target, write=lambda s: target.write(s.encode()))
    with patch.object(sys, 'stdin', SimpleNamespace(buffer=source)), patch.object(sys, 'stdout', output):
        exec(programs['BASE']+programs[kind], {})
    return target.getvalue() if kind == 'READ' else json.loads(target.getvalue())

with tempfile.TemporaryDirectory() as tmp, patch.object(Path, 'home', return_value=Path(tmp)):
    work = Path(tmp)/'stage'
    source = io.BytesIO()
    with zipfile.ZipFile(source, 'w') as z:
        z.writestr('result/out.txt', 'sample')
    data = dict(id='g42-abcd', work=str(work), temporary=False, upload=True, dirs=['result'])
    assert call('SETUP', data, source.getvalue())['ok']
    fresh=Path(tmp)/'ccd-sync'/data['id']
    clean=dict(data,work=str(fresh),fresh=True)
    assert call('SETUP',clean,source.getvalue())['ok']
    try: call('SETUP',clean,source.getvalue())
    except FileExistsError: pass
    else: raise AssertionError('reused clean directory')
    assert (fresh/'result/out.txt').read_text()=='sample'
    with zipfile.ZipFile(io.BytesIO(call('READ', data))) as z:
        assert z.read('result/out.txt') == b'sample'
    assert call('COMPARE', dict(data, entries=[['missing', 1, 1]]))['needed'] == [0]
    with patch('subprocess.Popen', return_value=SimpleNamespace(pid=42)) as stub:
        result = call('START', dict(data, gpu=3, cmd=['fixture-only', 'x y']))
        assert result['pid'] == 42
        assert stub.call_args.kwargs['env']['CUDA_VISIBLE_DEVICES'] == '3'
        assert stub.call_args.args[0][-2:] == ['fixture-only', 'x y']
    job = Path(tmp)/'.cache/ccd-gpu'/data['id']
    (job/'output').write_bytes(b'abc')
    (job/'exit').write_text('0')
    state = call('POLL', dict(data, pid=42, offset=1))
    assert state['exitCode'] == 0 and state['offset'] == 3 and state['chunk'] == 'YmM='
    owned = Path(tmp)/'.ccd-transfer'/data['id']
    managed = dict(data, work=str(owned), temporary=True, upload=False)
    from unittest.mock import Mock
    rm = Mock(avoids_symlink_attacks=True)
    assert call('SETUP', managed)['ok']
    with patch('shutil.rmtree', rm):
        for bad in (data, dict(managed, id='other')):
            try: call('CLEAN', bad)
            except ValueError: pass
            else: raise AssertionError('unmanaged cleanup')
        (owned/'.ccd-owner').write_text('other')
        try: call('CLEAN', managed)
        except ValueError: pass
        else: raise AssertionError('ownership mismatch')
        rm.assert_not_called()
        (owned/'.ccd-owner').write_text(data['id'])
        assert call('CLEAN', managed)['ok']
        rm.assert_called_once_with(owned)
print('PASS local RPC fixtures and Python syntax')
