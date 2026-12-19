'use strict';
const os = require('node:os');
const path = require('node:path');

const port = Number(process.env.CLOVA_NOTE_PORT || 4790);
const root = path.resolve(process.env.CLOVA_NOTE_ROOT || path.join(os.homedir(), '.agent-cli-hub', 'apps', 'clova-note'));
const controlFile = path.join(root, '.control');
const configFile = path.join(root, 'config.json');
const clovaHome = path.resolve(process.env.CLOVANOTE_HOME || path.join(os.homedir(), '.clovanote'));
const defaultVaultOut = path.resolve(process.env.CLOVANOTE_OUT || path.join(clovaHome, 'notes'));
const envFile = path.resolve(process.env.CLOVANOTE_ENV || path.join(clovaHome, '.env'));
const sessionFile = path.join(clovaHome, 'clovanote-session.json');

module.exports = {
  port,
  root,
  controlFile,
  configFile,
  clovaHome,
  defaultVaultOut,
  envFile,
  sessionFile,
};
