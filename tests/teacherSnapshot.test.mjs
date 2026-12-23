import test from 'node:test'
import assert from 'node:assert/strict'
import { checkedSnapshot } from '../src/lib/teacherSnapshot.js'
const month = '2026-12'
const data = { status: 'synced', mese: month, synced_at: '2026-12-01T10:00:00Z',
  totale: 17, breakdown: [{ compenso: '11.33' }, { compenso: 5.67 }] }
test('Only show a matching, balanced, official payout, including a real zero', () => {
  assert.equal(checkedSnapshot(data, month), data)
  for (const status of ['not_synced', 'estimated', 'teacher_not_linked']) {
    assert.equal(checkedSnapshot({ ...data, status }, month), null)
  }
  assert.equal(checkedSnapshot({ ...data, totale: 0, breakdown: [] }, month).totale, 0)
  assert.throws(() => checkedSnapshot(data, '2026-11'))
  for (const totale of [null, 17.01, 'invalid', -1]) {
    assert.throws(() => checkedSnapshot({ ...data, totale }, month))
  }
})
