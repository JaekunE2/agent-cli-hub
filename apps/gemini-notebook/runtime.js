'use strict';
const os = require('node:os');
const path = require('node:path');

const port = Number(process.env.GEMINI_NOTEBOOK_PORT || 4788);
const root = path.join(os.homedir(), '.agent-cli-hub', 'apps', 'gemini-notebook');
const controlFile = path.join(root, '.control');

module.exports = { port, root, controlFile };
