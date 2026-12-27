import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8').replaceAll('\r','')
const file=src('features/arxon-v2/components/HomeHeroLayout.tsx')
const constants=file.slice(file.indexOf('const RING ='),file.indexOf('function formatSessionTime'))
const arcs=file.slice(file.indexOf('function polar('),file.indexOf('function MineRing('))
const {paths,c,gap}=Function(stripTypeScriptTypes(constants+arcs+'const r=(RING-STROKE)/2;')+
  'return {paths:segmentPaths(88,88,r),c:2*Math.PI*r,gap:VISUAL_GAP}')()
assert.equal(paths.length,5)
for(const [i,p] of paths.entries()){
  const next=paths[i+1]?.offset??paths[0].offset+c
  assert.ok(next-p.offset>gap && !/NaN|Infinity/.test(p.d))
}
const ring=file.slice(file.indexOf('function MineRing('),file.indexOf('function MineNetToggle'))
assert.doesNotMatch(ring,/<mask|animateTransform/)
assert.match(ring,/to=\{offset - c\}/)
for(const path of ['walletFigma/flow/WalletTabs.tsx','features/arxon-v2/layout/NeonBottomNav.tsx']){
  assert.doesNotMatch(src(path),/backdropFilter:/i)
  assert.match(src(path),/#0a0c10/)
}
assert.match(src('index.css'),/html\.arxon-shell\s*\{\s*color-scheme: dark/)
assert.match(src('features/arxon-v2/pages/DashboardNeon.tsx'),/initial=\{preview \? "hidden" : false\}/)
console.log('PASS mining ring geometry and dashboard, shell and navigation paint source checks')
