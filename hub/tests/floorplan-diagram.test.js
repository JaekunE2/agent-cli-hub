'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { renderFloorplanDiagram } = require('../floorplan-diagram');
const { saveDiagram, diagramFile, diagramSource } = require('../floorplan-diagram-store');
const { createProjectRoutes } = require('../routes-projects');
const { scanFloorplan } = require('../workspace-floorplan');

const node = (id, file) => ({ id, name: file, relPath: file, endpoints: [], calls: [] });
const options = { title: 'Sample <script>', commit: '0'.repeat(40), locale: 'en', scannedAt: 0 };
const graph = {
  nodes: [node('a', 'server.js'), node('b', 'client.js'), node('c', 'other.js')],
  edges: [{ from: 'b', to: 'a', kind: 'api', label: 'GET /sample' }], stats: { files: 3 },
};

test('share diagram counts directed links across layers and retains disconnected files', () => {
  const complete = {
    nodes: [
      { ...graph.nodes[0], layer: 'api' }, { ...graph.nodes[1], layer: 'ui' },
      { ...graph.nodes[2], layer: 'test' }, { ...node('d', 'model.js'), layer: 'data' },
      { ...node('e', 'store.js'), layer: 'data' },
    ],
    edges: [...graph.edges, { from: 'd', to: 'e', kind: 'import', label: 'store.js' }],
    stats: { files: 5 },
  };
  const result = renderFloorplanDiagram(complete, options);
  assert.equal((result.svg.match(/class="cell linked"/g) || []).length, 2);
  assert.match(result.svg, /href="#links-ui-api" aria-label="UI → API · 1"/);
  assert.match(result.svg, /href="#links-data-data"/);
  assert.match(result.html, /GET \/sample/);
  assert.match(result.html, /Sample &lt;script&gt;/);
  assert.match(result.html, /Source commit/);
  assert.match(result.html, /id="files-test"[\s\S]*other\.js/);
  assert.doesNotMatch(result.html, /fonts\.googleapis/);
  assert.equal(result.evidence.length, 5);
  assert.ok(result.evidence.every(entry => /^node-[a-f0-9]{16}$/.test(entry.id)));
  const repeat = renderFloorplanDiagram(complete, { ...options, scannedAt: 10 });
  assert.deepEqual(repeat.evidence.map(e => e.id), result.evidence.map(e => e.id));
  assert.doesNotMatch(renderFloorplanDiagram({ ...graph, edges: [] }, options).svg, /class="cell linked"/);
});

test('source excerpt is served separately and the snapshot cannot follow a path out of the workspace', async t => {
  const temp = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(temp, 'hub-floorplan-share-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(dir)), temp);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const project = path.join(dir, 'workspace');
  await fs.mkdir(project);
  await fs.writeFile(path.join(project, 'server.js'), 'private source line');
  await fs.writeFile(path.join(dir, 'outside.js'), 'outside source');
  const fixture = { ...graph, nodes: [node('a', 'server.js'), node('b', '../outside.js')] };
  const { evidence } = renderFloorplanDiagram(fixture, options);
  const file = await saveDiagram(dir, project, fixture, options);
  const html = await fs.readFile(file.path, 'utf8');
  assert.doesNotMatch(html, /private source line|outside source/);
  assert.equal((await diagramSource(dir, file.id, evidence.find(row => row.path === 'server.js').id)).lines[0], 'private source line');
  assert.deepEqual((await diagramSource(dir, file.id, evidence.find(row => row.path === '../outside.js').id)).lines, []);
  assert.equal(diagramFile(dir, '../outside', 'html'), null);
  assert.equal(diagramFile(dir, file.id, 'source'), null);
  assert.equal(await diagramSource(dir, file.id, 'unlisted'), null);
});

test('share diagrams can render Python imports outside the overview node limit', async t => {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'hub-python-floorplan-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const files = {
    ...Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`a${i}/main.py`, '# filler\n'])),
    'src/pkg/main.py': 'from . import (\n    helper as local, # a sibling\n)\nfrom ..shared import task\nimport pkg.util as util, nonexistent\n',
    'src/pkg/helper.py': 'pass\n',
    'src/pkg/util.py': 'pass\n',
    'src/shared.py': 'def task(): pass\n',
  };
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  const overview = scanFloorplan(dir);
  const full = scanFloorplan(dir, { fullGraph: true });
  assert.equal(overview.nodes.length, 120);
  assert.equal(full.nodes.length, 124);
  assert.doesNotMatch(renderFloorplanDiagram(overview, options).svg, /class="cell linked"/);
  const paths = new Map(full.nodes.map(node => [node.id, node.relPath]));
  assert.deepEqual(full.edges.map(edge => [paths.get(edge.from), paths.get(edge.to)]).sort(), [
    ['src/pkg/main.py', 'src/pkg/helper.py'],
    ['src/pkg/main.py', 'src/pkg/util.py'],
    ['src/pkg/main.py', 'src/shared.py'],
  ]);
  const diagram = renderFloorplanDiagram(full, options);
  assert.match(diagram.svg, /aria-label="Core → Core · 3"/);
  assert.equal(diagram.evidence.length, 124);
});

test('unregistered workspaces resolve from a managed terminal or a recorded session', async t => {
  const temp = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(temp, 'hub-session-diagram-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(dir)), temp);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const workspace = path.join(dir, 'workspace');
  await fs.mkdir(workspace);
  const seen = [], pinned = [];
  const { handleProjectRoutes } = createProjectRoutes({
    baseDir: dir, config: {}, projects: { list: () => [] },
    terms: new Map([['31', { id: '31', cwd: workspace }]]),
    index: { get: id => id === 'recorded' ? { cwd: workspace } : null },
    scanFloorplan: (cwd, opts) => { seen.push([cwd, opts.fullGraph]); return { ...graph, exists: true, scannedAt: 0 }; },
    artifactsMod: { pinFile: key => pinned.push(key) },
  });
  const post = async selection => {
    let result;
    const url = new URL('http://localhost/api/projects/floorplan/diagram?cwd=unexpected');
    await handleProjectRoutes(url.pathname, url, { method: 'POST' }, null, async () => selection,
      (_res, status, body) => { result = { status, body }; }, () => true);
    return result;
  };
  assert.equal((await post({ sessionId: 'unknown', cwd: workspace })).status, 400);
  assert.equal((await post({ sessionId: 'term:31' })).status, 200);
  assert.equal((await post({ sessionId: 'recorded' })).status, 200);
  assert.deepEqual(seen, [[workspace, true], [workspace, true]]);
  assert.deepEqual(pinned, ['term:31', 'recorded']);
});
