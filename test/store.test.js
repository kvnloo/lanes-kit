import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createBlackboard, createLanesStore } from '../src/index.js'

test('store stamps spin-up and word times on its clock and derives the call state', () => {
  let now = 0
  const store = createLanesStore({ clock: () => now, config: [{ id: 'fast-1', role: 'fast' }] })
  const b = createBlackboard()
  now = 1
  let v = store.update(b.read())
  assert.equal(v.lanes[0].since, 1, 'a configured lane spins up when first seen')
  assert.equal(v.call.state, 'idle')
  now = 2
  b.setLane('large-1', 'thinking', { epoch: 0 })
  v = store.update(b.read())
  assert.equal(v.call.state, 'thinking', 'any thinking lane makes the call think unless set explicitly')
  assert.equal(v.lanes.find(l => l.id === 'large-1').since, 2)
  now = 3
  b.write({ author: 'large-1', text: 'done', epoch: 0 })
  b.setLane('large-1', 'answered', { epoch: 0 })
  v = store.update(b.read())
  const large = v.lanes.find(l => l.id === 'large-1')
  assert.equal(large.textAt, 3)
  assert.equal(large.since, 2, 'spin-up time is kept')
  now = 4
  v = store.setCall('answered', { said: 'Done.' })
  assert.equal(v.call.state, 'answered')
  assert.equal(v.call.saidAt, 4)
  assert.equal(v.feed.items.length, 1)
})
