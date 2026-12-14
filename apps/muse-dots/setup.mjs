import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'

process.chdir(import.meta.dirname)
const rev = '4862100561ec537b481b0f8e20d108dad8435035'
const response = await fetch('https://raw.githubusercontent.com/TriSBie/muse-chat-mcp/' + rev + '/muse-driver.mjs')
if (!response.ok) throw Error('드라이버 다운로드 실패 ' + response.status)
const data = Buffer.from(await response.arrayBuffer())
if (createHash('sha256').update(data).digest('hex') !==
    '0d31e74f32f7b7876be0278cadec133203461456d7cea5e8f802ec500c730540') {
  throw Error('드라이버 검증 실패')
}
execSync('npm install --ignore-scripts --no-audit --no-fund', { stdio: 'inherit' })
writeFileSync('muse-driver.mjs', data)
console.log('Muse 준비 완료')
