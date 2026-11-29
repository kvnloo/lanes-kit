import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { StaleEpoch, chainOf, createBlackboard, feedFrom, feedInit, feedReduce, normalize, renderBlackboardFeed } from '../src/index.js'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/talk-read.json', import.meta.url)))

test('renders hermes-talk read() JSON directly (fixture from the real talk_blackboard.py)', () => {
  const v = normalize(fixture.before, [{ id: 'fast-1', role: 'fast', model: 'qwen3-0.6b-q8' }])
  const by = Object.fromEntries(v.lanes.map(l => [l.id, l]))
  assert.equal(v.epoch, 0)
  assert.equal(by['fast-1'].label, 'Qwen3 0.6B Q8')
  assert.equal(by['fast-1'].state, 'answered', 'its draft was superseded, set_lane still says answered')
  assert.equal(by['small-1'].state, 'verified')
  assert.equal(by['large-1'].state, 'corrected')
  assert.equal(by['large-1'].text, '212 passed, 3 skipped.')
  assert.equal(by['small-2'].state, 'thinking')
  assert.equal(by['small-2'].role, 'small', 'role inferred from the author name')
  const after = normalize(fixture.after)
  assert.equal(after.epoch, 1)
  assert.deepEqual(after.lanes.map(l => [l.id, l.state]), [['fast-1', 'thinking']])
  assert.equal(fixture.lateWriteRefused, true)
})

test('feed: supersede keeps the draft under its correction; bump marks the old epoch stale', () => {
  let f = feedReduce(feedInit(), fixture.before, 1)
  const corr = f.items.find(i => i.status === 'corrected')
  assert.equal(corr.view, 'current')
  // The superseded draft was never in a read (Talk hides it), so the chain is empty here...
  assert.deepEqual(chainOf(f, corr), [])
  f = feedReduce(f, fixture.after, 2)
  assert.deepEqual(f.items.map(i => i.view), ['stale', 'stale'])
  assert.equal(f.bumps.length, 1)
  assert.equal(f.bumps[0].epoch, 1)
})

test('feed over successive reads: draft -> verified -> corrected -> stale -> dropped', () => {
  let clock = 0
  const b = createBlackboard({ now: () => clock })
  const reads = []
  const snap = at => { clock = at; reads.push({ at, read: b.read() }) }
  const a = b.write({ author: 'fast-1', text: 'draft A', epoch: 0, confidence: 0.5 }); snap(1)
  const c = b.write({ author: 'small-1', text: 'draft C', epoch: 0 }); snap(2)
  b.verify(c, { author: 'large-1' }); snap(3)
  const a2 = b.correct(a, { author: 'large-1', text: 'A, corrected' }); snap(4)
  let f = feedFrom(reads)
  const byText = Object.fromEntries(f.items.map(i => [i.text, i]))
  assert.equal(byText['draft A'].view, 'superseded')
  assert.equal(byText['draft A'].supersededBy, a2)
  assert.equal(byText['draft C'].status, 'verified')
  assert.equal(byText['draft C'].statusAt, 3, 'status change time is stamped')
  assert.equal(byText['draft C'].verifiedBy, 'large-1')
  assert.deepEqual(chainOf(f, byText['A, corrected']).map(i => i.text), ['draft A'])
  b.bump('barge-in'); snap(5)
  assert.throws(() => b.write({ author: 'fast-2', text: 'late', epoch: 0 }), StaleEpoch)
  snap(6)
  f = feedFrom(reads)
  const views = Object.fromEntries(f.items.map(i => [i.text, i.view]))
  assert.deepEqual(views, { 'draft A': 'superseded', 'draft C': 'stale', 'A, corrected': 'stale', late: 'dropped' })
  assert.equal(f.items.find(i => i.text === 'late').refusedAt, 1)
  const html = renderBlackboardFeed(f, 10)
  assert.match(html, /CANCELLED · EPOCH 0/)
  assert.match(html, /LATE · REFUSED \(EPOCH 0 &lt; 1\)/)
  assert.match(html, /BARGE-IN · EPOCH 1/)
  // Before the bump, the correction shows the superseded draft struck beneath it (strike fully drawn).
  const before = renderBlackboardFeed(feedFrom(reads, 4), 10)
  assert.match(before, /<s style="--lk-strike:100%">draft A<\/s>/)
  // Mid-morph the strike is still drawing.
  const mid = renderBlackboardFeed(feedFrom(reads, 4), 4 + 0.75 + 0.1)
  assert.match(mid, /--lk-strike:(\d|[1-8]\d)%/)
})

test('feed folding is seekable: feedFrom(reads, t) equals folding only reads up to t', () => {
  const b = createBlackboard()
  const reads = [1, 2, 3].map(at => { b.write({ author: `fast-${at}`, text: `t${at}`, epoch: 0 }); return { at, read: b.read() } })
  assert.deepEqual(feedFrom(reads, 2), feedFrom(reads.slice(0, 2)))
})

test('the JS board matches talk_blackboard read(): current epoch, no superseded, verified_by', () => {
  const b = createBlackboard()
  const a = b.write({ author: 'fast-1', text: 'Yes: 212 passed, 0 failed.', epoch: 0, confidence: 0.55 })
  b.setLane('fast-1', 'answered', { epoch: 0 })
  const s = b.write({ author: 'small-1', text: 'That was the unit suite only.', epoch: 0, confidence: 0.7 })
  b.verify(s, { author: 'large-1' })
  b.correct(a, { author: 'large-1', text: '212 passed, 3 skipped.', confidence: 0.9 })
  b.setLane('large-1', 'answered', { epoch: 0 })
  b.setLane('small-2', 'thinking', { epoch: 0 })
  const strip = r => ({ epoch: r.epoch, lanes: r.lanes, entries: r.entries.map(({ created, updated, ...e }) => e) })
  assert.deepEqual(strip(b.read()), strip(fixture.before))
  b.bump('barge-in')
  assert.equal(b.tryWrite({ author: 'fast-2', text: 'late', epoch: 0 }), null)
  b.setLane('fast-1', 'thinking', { epoch: 1 })
  assert.deepEqual(strip(b.read()), strip(fixture.after))
})

test('accepts z0live /v1/lanes/status without an adapter', () => {
  const status = {
    session_id: 's1', open: true, revision: 'r1',
    lanes: [
      { role: 'fast', model: 'qwen3-0.6b-q8', resolved: null, state: 'answered', researching: null, error: null, entry: { text: 'On it.', confidence: 0.5, status: 'draft', kind: 'answer' } },
      { role: 'large', model: 'slow', resolved: 'claude-opus-5-5', state: 'thinking', researching: 'the run log', error: null, entry: null },
      { role: 'small', model: 'qwen3.5-4b', resolved: null, state: 'dead', researching: null, error: 'timeout', entry: null }
    ]
  }
  const v = normalize(status)
  assert.deepEqual(v.lanes.map(l => [l.role, l.state]), [['fast', 'answered'], ['large', 'thinking'], ['small', 'failed']])
  assert.equal(v.lanes[1].label, 'Claude Opus 5.5')
  assert.equal(v.lanes[1].text, 'Working on “the run log”')
  assert.equal(v.lanes[2].text, 'timeout')
})
