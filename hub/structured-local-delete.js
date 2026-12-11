'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { assertLocalPath } = require('./structured-local-folders');

function localDeleteTool(cwd, control, signal, directory, autoApprove) {
  return [async ({ path: requested, recursive = false }) => {
    if (typeof requested !== 'string' || !requested.trim() || requested.length > 1024 || /[\x00-\x1f]/.test(requested) ||
        typeof recursive !== 'boolean') {
      throw Object.assign(new Error('Provide a path and an optional recursive boolean'), { code: 'TOOL_ARGUMENTS' });
    }
    const absolute = assertLocalPath(path.resolve(cwd, requested));
    if (absolute === path.parse(absolute).root) throw new Error('A filesystem root cannot be deleted');
    const locate = () => assertLocalPath(path.join(directory(path.dirname(absolute)), path.basename(absolute)));
    const target = locate();
    const before = fs.lstatSync(target, { bigint: true });
    const folder = before.isDirectory();
    if (!folder && recursive) throw new Error('Only directories support recursive deletion');
    const kind = folder ? (recursive ? '폴더와 하위 항목' : '빈 폴더') : (before.isSymbolicLink() ? '링크' : '파일');
    const choice = autoApprove() ? 'allow' : await control.ask(kind + '을(를) 삭제할까요?\n' + target,
      [{ value: 'allow', label: '삭제 승인' }, { value: 'deny', label: '거부' }], 'deny');
    signal.throwIfAborted();
    if (choice !== 'allow') throw Object.assign(new Error('The user did not approve this deletion'), { code: 'TOOL_DENIED' });
    if (locate() !== target) throw new Error('Deletion target changed after approval was requested');
    const current = fs.lstatSync(target, { bigint: true });
    if (current.dev !== before.dev || current.ino !== before.ino ||
        current.birthtimeNs !== before.birthtimeNs || current.isDirectory() !== folder ||
        current.isSymbolicLink() !== before.isSymbolicLink()) {
      throw new Error('Deletion target changed after approval was requested');
    }
    if (!folder) await fs.promises.unlink(target);
    else if (recursive) await fs.promises.rm(target, { recursive: true });
    else await fs.promises.rmdir(target);
    return { deleted: true, path: target, recursive };
  }, 'Delete a local file, a link, or an empty directory under the Hub deletion approval setting. Pass recursive: true to delete a directory and its contents. Links are removed without deleting their targets.', {
    type: 'object', properties: { path: { type: 'string' }, recursive: { type: 'boolean' } }, required: ['path'],
  }];
}

module.exports = { localDeleteTool };
