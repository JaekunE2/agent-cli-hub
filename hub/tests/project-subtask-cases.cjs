'use strict';
const settings = { agent: 'local', serverId: 'default', model: 'fixture-model', effort: 'auto' };
const parent = { id: 'main', title: 'Settings', detail: 'Split', stage: 'planned', termId: '', after: [], writePaths: ['src'] };
const plan = () => ({ tasks: ['src/core.js', 'src/view.js'].map(title => ({
  title, after: [], writePaths: [title], checks: ['Verify ' + title], detail: 'Build', kind: 'dev',
})) });

module.exports = { settings, parent, plan };
