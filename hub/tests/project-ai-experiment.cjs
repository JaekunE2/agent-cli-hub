'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { score, names: all } = require('./project-ai-cases.cjs');

module.exports = (mode, suite, invoke, runs, windows) => {
  const outputs = require('./project-ai-inputs.cjs').outputs[suite];
  const parallel = mode === 'parallel', single = suite === 'single';
  const parts = all.map(() => Promise.withResolvers());
  const files = new Map();
  return { files, outputs, groups: single ? [outputs, [], []] : null,
    stop: () => parts.forEach(part => part.resolve('FAILED')),
    needsRegistry: suite === 'shared',
    async run(cwd, paths, id) {
      const index = Number(id.slice(1));
      const names = parallel ? [all[index]] : all;
      const registry = suite === 'shared' && index ? fs.readFileSync(path.join(cwd, outputs[0]), 'utf8') : '';
      if (registry === 'FAILED' || runs.some(r => r.error)) {
        parts[index].resolve('FAILED');
        paths.forEach(file => files.set(file, 'FAILED'));
        return paths.map(() => 'FAILED');
      }
      const at = Date.now();
      let result;
      try { result = await invoke({ cwd, names, mode, suite, registry }); }
      catch { result = { error: true, answer: '' }; }
      const end = Date.now();
      windows.push({ at, end, phase: 'writing' });
      const { answer, ...metrics } = result;
      const correct = score(answer, names, suite);
      runs.push({ ...metrics, task: index, ms: end - at, checkedAt: Date.now(), passed: Object.keys(correct).length });
      // Never execute or persist model text. Only verified values and fixed failure markers reach Git.
      const data = names.map(n => correct[n] || 'FAILED');
      let values = data;
      if (single) {
        if (parallel) {
          parts[index].resolve(data[0]);
          if (!paths.length) return [];
          values = await Promise.all(parts.map(p => p.promise));
        }
        values = [JSON.stringify(values.map(v => v === 'FAILED' ? v : JSON.parse(v)))];
      }
      paths.forEach((file, i) => files.set(file, values[i]));
      return values;
    } };
};
