'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {Script} = require('node:vm');
const {execFileSync} = require('node:child_process');
const cwd = path.resolve(__dirname, '..');
const options = {cwd, encoding:'utf8', windowsHide:true};
const productFiles = require('./product-files');
const counts = {}, native = [], py = [];

for (const file of productFiles('js','mjs','cjs','json','ps1','py','cs')) {
  const ext = path.extname(file).slice(1);
  const full = path.join(cwd, file);
  counts[ext] = (counts[ext] || 0) + 1;
  if (ext === 'ps1' || ext === 'cs') native.push(file);
  else if (ext === 'py') py.push(file);
  else {
    const code = fs.readFileSync(full,'utf8').replace(/^\uFEFF/, '');
    if (ext === 'json') {
      try { JSON.parse(code); }
      catch (e) { throw new Error(file + ': invalid JSON ' + (e.message.match(/at position \d+/)?.[0] || '')); }
    } else {
      // Let Node resolve module syntax and CJS wrappers.
      if (ext !== 'mjs') {
        try { new Script(code, {filename:file}); continue; } catch {}
      }
      execFileSync(process.execPath, ['--check', full], {...options, stdio:'inherit'});
    }
  }
}
if (!counts.js || !counts.json || !counts.ps1 || !counts.cs || !py.length) throw new Error('Incomplete source list');
const checkPython = exe => execFileSync(exe, ['-I','-B','-c',
  'import sys\nfor p in sys.argv[1:]: compile(open(p,"rb").read(),p,"exec")', ...py],
  {...options, stdio:'inherit'});
try { checkPython(process.env.CCD_PYTHON || 'python'); }
catch (e) {
  if (e.code !== 'ENOENT' || process.env.CCD_PYTHON) throw e;
  if (process.platform !== 'win32') checkPython('python3');
  else {
    const dir = require('./test-tools.cjs').pythonDir(process.env.LOCALAPPDATA);
    if (!dir) throw e;
    checkPython(path.join(dir,'python.exe'));
  }
}
execFileSync(process.platform === 'win32' ? 'powershell.exe' : 'pwsh', ['-NoProfile','-NonInteractive','-Command',String.raw`
  $ErrorActionPreference = 'Stop'
  [Console]::InputEncoding = [Text.Encoding]::UTF8
  foreach ($file in (ConvertFrom-Json ([Console]::In.ReadToEnd()))) {
    if ($file.EndsWith('.cs')) { Add-Type -LiteralPath $file; continue }
    $errors = $null
    $source = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $file))
    $null = [Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$errors)
    if ($errors) { throw "$file line $($errors[0].Extent.StartLineNumber) $($errors[0].ErrorId)" }
  }`], {...options, input:JSON.stringify(native), stdio:['pipe','inherit','inherit']});
console.log('Checked sources', counts);
