import assert from 'node:assert/strict'
import {turnstileErrorMessage as message} from '../../src/lib/turnstileErrors.ts'
for (const code of ['300010','110200','200500','110600','600010']) {
  assert.ok(message(code).includes(code))
}
assert.match(message('110200'),/not authorized/)
for (const code of [undefined,'','timeout','script_load_failed','fixture-private-value']) {
  assert.ok(message(code).length)
  assert.ok(!message(code).includes('fixture-private-value'))
}
console.log('PASS Turnstile numeric diagnostic codes and fallback messages')
