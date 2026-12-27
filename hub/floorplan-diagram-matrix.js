'use strict';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function collectGraph(floorplan, layerNames) {
  const groups = new Map(Object.keys(layerNames).map(id => [id, []]));
  const nodes = new Map();
  for (const node of floorplan.nodes) {
    const layer = node.layer === 'docs' ? 'config' : node.layer;
    const group = groups.has(layer) ? layer : 'service';
    groups.get(group).push(node);
    nodes.set(node.id, { node, group });
  }
  const pairs = new Map();
  for (const edge of floorplan.edges) {
    const from = nodes.get(edge.from), to = nodes.get(edge.to);
    if (!from || !to || from === to) continue;
    const id = `links-${from.group}-${to.group}`;
    if (!pairs.has(id)) pairs.set(id, { from: from.group, to: to.group, links: [] });
    pairs.get(id).links.push(edge);
  }
  return { nodes, groups: [...groups].filter(([, members]) => members.length), pairs };
}

function renderMatrix({ groups, pairs }, names, label, title, styles) {
  const left = 176, top = 60, column = 82, row = 52;
  const width = left + groups.length * column + 12, height = top + groups.length * row + 12;
  const headers = groups.map(([group], i) =>
    `<text text-anchor="middle" x="${left + i * column + column / 2}" y="48">${names[group]}</text>`).join('');
  const rows = groups.map(([from, files], r) => {
    const y = top + r * row;
    const cells = groups.map(([to], c) => {
      const id = `links-${from}-${to}`, count = pairs.get(id)?.links.length || 0;
      const x = left + c * column;
      const cell = `<rect class="cell${count ? ' linked' : ''}" x="${x + 3}" y="${y + 3}" width="${column - 6}" height="${row - 6}" rx="5"/><text text-anchor="middle" x="${x + column / 2}" y="${y + 32}">${count || '·'}</text>`;
      return count ? `<a href="#${id}" aria-label="${names[from]} → ${names[to]} · ${count}"><title>${names[from]} → ${names[to]} · ${count}</title>${cell}</a>` : cell;
    }).join('');
    return `<a href="#files-${from}"><text x="16" y="${y + 22}">${names[from]}</text><text class="muted" x="16" y="${y + 41}">${label.files} ${files.length}</text></a>${cells}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-labelledby="diagram-title">
<title id="diagram-title">${escape(title)} · ${label.architecture}</title><style>${styles}</style>
<rect width="${width}" height="${height}" fill="var(--paper)"/>
<text class="muted" x="16" y="25">${label.axes}</text>${headers}${rows}</svg>`;
}

module.exports = { escape, collectGraph, renderMatrix };
