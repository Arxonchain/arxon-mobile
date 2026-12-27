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
  if(!pid) throw Error("Missing Lab A memory header")
  if(pid!==expected) throw Error("Memory report PID changed")
  const values=[/TOTAL PSS:\s*(\d+)/,/TOTAL RSS:\s*(\d+)/,/TOTAL SWAP PSS:\s*(\d+)/,/Graphics:\s*(\d+)/,/WebViews:\s*(\d+)/,/Activities:\s*(\d+)/]
    .map(re=>mem.match(re)?.[1]??'NA')
  if(values[0]==='NA')throw Error('Android memory report unavailable')
  return [pid,...values].join(',')
}
function current(read){
  const value=read('pidof',target,'||','echo','ABSENT')
  if(value==='ABSENT')return null
  if(!/^\d+$/.test(value))throw Error('Unexpected PID report')
  return value
}
export function diagnose(pid,read=shell){
  if(!/^\d+$/.test(pid))throw Error('Expected a numeric PID')
  const now=current(read)
  const state=!now?'absent':now===pid?'same PID':'different PID'
  const lines=['Expected PID '+pid+', current '+(now??'none')+' ('+state+')']
  const history=read('dumpsys','activity','exit-info',target)
  for(const record of history.split(/(?=timestamp=)/)){
    if(!record.startsWith('timestamp=') || !record.includes(' pid='+pid+' '))continue
    const fields=record.match(/process=(\S+)\s+reason=(\d+)(?:\s+\(([^)]*)\))?/)
    if(fields?.[1]!==target)continue
    lines.push(record.split(' pid=')[0].slice(0,40)+' reason='+fields[2]+' '+(fields[3]||''))
  }
  if(lines.length===1)lines.push('No matching main process exit record available')
  return lines.join('\n')
}
export async function collect(pid,read=shell,pause=sleep){
  for(let attempt=0;attempt<3;attempt++){
    const report=read('dumpsys','meminfo',target)
    try{return sample(report,pid)}
    catch(error){
      if(current(read)!==pid)throw Error('Lab A PID changed or disappeared')
      if(attempt===2)throw Error('Memory report unavailable after three attempts with unchanged PID')
      console.error(error.message+' with unchanged PID. Retrying.')
      await pause(1500)
    }
  }
}
export function pressure(info,score){
  const kb=name=>Number(info.match(new RegExp('^'+name+':\\s*(\\d+)','m'))?.[1]??NaN)
  const delta=kb('SwapTotal')-kb('SwapFree')
  return [kb('MemAvailable'),delta,/^-?\d+$/.test(score)?Number(score):NaN]
    .map(n=>Number.isFinite(n)?n:'NA').join(',')
}
async function main(){
  if(process.argv[2]==='--exit-info')return console.log(diagnose(process.argv[3]))
  const pid=current(shell)
  if(!pid)throw Error('Open Lab A first')
  console.log('time,pid,pssKB,rssKB,swapPssKB,graphicsKB,webViews,activities,batteryPercent,tempTenthsC,availableKB,systemSwapUsedKB,oomScoreAdj')
  for(let i=0;i<=20;i++){
    if(i)await sleep(30000)
    let row
    try{row=await collect(pid)}
    catch(error){
      console.error(error.message)
      console.error(diagnose(pid))
      process.exitCode=1
      return
    }
    let battery=''
    try{battery=shell('dumpsys','battery')}catch{console.error('Battery report unavailable')}
    let info='',score=''
    try{info=shell('cat','/proc/meminfo')}catch{}
    try{score=shell('cat','/proc/'+pid+'/oom_score_adj','2>/dev/null','||','true')}catch{}
    console.log([new Date().toISOString(),row,battery.match(/level:\s*(\d+)/)?.[1]??'NA',battery.match(/temperature:\s*(\d+)/)?.[1]??'NA',pressure(info,score)].join(','))
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  main().catch(error=>{console.error(error.message);process.exitCode=1})
}
