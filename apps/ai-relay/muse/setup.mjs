import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

process.chdir(import.meta.dirname)
const rev = '4862100561ec537b481b0f8e20d108dad8435035'
const response = await fetch('https://raw.githubusercontent.com/TriSBie/muse-chat-mcp/' + rev + '/muse-driver.mjs')
if (!response.ok) throw Error('드라이버 다운로드 실패 ' + response.status)
const data = Buffer.from(await response.arrayBuffer())
if (createHash('sha256').update(data).digest('hex') !==
    '0d31e74f32f7b7876be0278cadec133203461456d7cea5e8f802ec500c730540') {
  throw Error('드라이버 검증 실패')
}
if (!process.argv.includes('--driver-only')) execSync('npm install --ignore-scripts --no-audit --no-fund', { stdio: 'inherit' })
// Apply Hub hooks only to the verified, pinned driver revision.
const lines=data.toString('utf8').split('\n')
for(const edit of JSON.parse(readFileSync('driver-edits.json','utf8')))lines.splice(...edit)
const driver=lines.join('\n')
if(createHash('sha256').update(driver).digest('hex')!=='612a22c610ac43f76176d61d19f88dcae7bf99644b3b12fafc2a99d636438c28')throw Error('Hub 연동 패치 검증 실패')
writeFileSync('muse-driver.mjs',driver)
console.log('Muse 준비 완료')
