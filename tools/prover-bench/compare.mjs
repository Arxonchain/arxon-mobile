// Each invocation gets a separate process so neither setting inherits warm keys.
export function compare(run, rest = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000)) {
  const samples = []
  for (const threads of [2,3,3,2]) {
    if (samples.length) rest()
    console.log('Synthetic run', samples.length+1, 'Rayon workers:', threads)
    const output = run(threads)
    console.log(output.trim())
    if (!output.includes('PASS synthetic proofs verified')) throw Error('Unverified run')
    const sample = {threads}
    for (const field of ['warm','shield','transfer','unshield']) {
      const row = output.split(/\r?\n/).find(line => line.startsWith(field+'_ms='))
      const ms = Number(row?.split(' ')[0].split('=')[1])
      if (!Number.isSafeInteger(ms) || ms < 1) throw Error('Missing timing for '+field)
      sample[field+'_ms'] = ms
    }
    const rss = output.match(/VmHWM:\s+(\d+)\s+kB/)
    sample.peak_kib = rss ? Number(rss[1]) : null
    samples.push(sample)
  }
  console.table(samples)
  return samples
}
