import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
const target='xyz.arxonchain.app.recoverya'
const sdk=process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA,'Android','Sdk'))
const adb=sdk?join(sdk,'platform-tools',process.platform==='win32'?'adb.exe':'adb'):'adb'
const shell=(...args)=>execFileSync(adb,['-d','shell',...args],{encoding:'utf8',timeout:20000}).trim()
export function sample(mem,expected){
  const pid=mem.match(/MEMINFO in pid (\d+) \[xyz\.arxonchain\.app\.recoverya\]/)?.[1]
  if(!pid || pid!==expected) throw Error('Lab A process missing or restarted. Stop and inspect Android exit info.')
  const values=[/TOTAL PSS:\s*(\d+)/,/TOTAL RSS:\s*(\d+)/,/TOTAL SWAP PSS:\s*(\d+)/,/Graphics:\s*(\d+)/,/WebViews:\s*(\d+)/,/Activities:\s*(\d+)/]
    .map(re=>mem.match(re)?.[1]??'NA')
  if(values[0]==='NA')throw Error('Android memory report unavailable')
  return [pid,...values].join(',')
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const pid=shell('pidof',target)
  if(!/^\d+$/.test(pid))throw Error('Open Lab A first')
  console.log('time,pid,pssKB,rssKB,swapPssKB,graphicsKB,webViews,activities,batteryPercent,tempTenthsC')
  for(let i=0;i<=20;i++){
    if(i)await sleep(30000)
    const row=sample(shell('dumpsys','meminfo',target),pid)
    const battery=shell('dumpsys','battery')
    console.log([new Date().toISOString(),row,battery.match(/level:\s*(\d+)/)?.[1]??'NA',battery.match(/temperature:\s*(\d+)/)?.[1]??'NA'].join(','))
  }
}
