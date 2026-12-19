'use strict';

// Keep a file's checks together. Untagged checks need the shared test result.
function batches(items, limit) {
  const files = new Map(), runtime = [];
  for (const item of items) {
    if (item.reused) continue;
    if (!item.file) runtime.push(item.id);
    else {
      if (!files.has(item.file)) files.set(item.file, []);
      files.get(item.file).push(item.id);
    }
  }
  const split = (groups, count) => {
    const bins = Array.from({ length: count }, () => []);
    for (const group of groups.sort((a, b) => b.length - a.length)) {
      const next = bins.reduce((a, b) => a.length <= b.length ? a : b);
      next.push(...group);
    }
    return bins;
  };
  const readers = Math.min(limit || 2, 4);
  const fileCount = Math.min(files.size, readers);
  const dynamicCount = Math.min(readers, Math.ceil(runtime.length / 3));
  return [...split([...files.values()], fileCount), ...split(runtime.map(id => [id]), dynamicCount)];
}

function layout(state, limit) {
  if (!state.parts) {
    // Existing on-disk worker claims must retain their original part numbers and checks.
    state.parts = state.adaptive ? batches(state.items, limit) : Array.from({ length: state.groups }, (_, i) =>
      state.items.filter((_, n) => n % state.groups === i).map(item => item.id));
    state.groups = state.parts.length;
  }
  return state.parts.map(ids => ids.map(id => state.items.find(item => item.id === id)));
}

function createVerification(project, task) {
  if (!task.checks?.length) return;
  const groups = Math.min(project.maxConcurrent || 2, 4, Math.ceil(task.checks.length / 3));
  return { groups, adaptive: true, items: task.checks.map((text, i) => ({ id: i + 1, text })) };
}

module.exports = { layout, createVerification };
