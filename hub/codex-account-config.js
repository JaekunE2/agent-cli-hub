'use strict';

// Codex records a plugin's resolved content digest per home. Keep only an
// existing digest for the exact same hook and trust decision in both homes.
const section = /^\[hooks\.state\."[\w.-]+@[\w.-]+:[\w./:-]+"\][ \t]*\r?\n(?:^(?:trusted_(?:content_)?hash = "sha256:[0-9a-f]{64}"|enabled = (?:true|false))[ \t]*(?:\r?\n|$))+/gm;
const content = /^trusted_content_hash = "sha256:[0-9a-f]{64}"/m;

module.exports = function accountConfig(main, local) {
  if (!local || main === local || /"""|'''/.test(main + local)) return main;
  function identity(block) {
    return block.replace(content, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).join('\n');
  }
  const prior = new Map();
  for (const [block] of local.matchAll(section)) {
    const key = identity(block);
    if (key.includes('\ntrusted_hash = '))
      prior.set(key,prior.has(key) ? null : block.match(content)?.[0]);
  }
  return main.replace(section, block => {
    const digest = prior.get(identity(block));
    return digest ? block.replace(content,digest) : block;
  });
};
