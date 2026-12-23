import {readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

const root=fileURLToPath(new URL('../../',import.meta.url))
const tests=readdirSync(new URL('.',import.meta.url)).filter(name=>/^check(?:-.*)?\.mjs$/.test(name)).sort()
const failed=[]
for(const name of tests){
  console.log('Running',name)
  const result=spawnSync(process.execPath,['--no-warnings','tools/recovery-lab/'+name],{cwd:root,stdio:'inherit'})
  if(result.error) console.error(result.error.message)
  if(result.status!==0) failed.push(name)
}
console.log(tests.length-failed.length,'of',tests.length,'local checks passed. Device tests are separate.')
if(failed.length || !tests.includes('check-v2.mjs')){
  console.error('Incomplete checks',...failed)
  process.exitCode=1
}
