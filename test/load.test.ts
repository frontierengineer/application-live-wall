import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DaemonContext } from '../../application';
import { busyBetween, processorTime, startMeasuring, usedByVmStat } from '../src/load.ts';

const cpu = (user: number, idle: number) => ({ times: { user, nice: 0, sys: 0, irq: 0, idle } });

test('the processor in use is the part of the time between two readings that was not idle, over every core', () => {
  assert.equal(busyBetween(processorTime([cpu(0, 0), cpu(0, 0)]), processorTime([cpu(100, 0), cpu(0, 100)])), 0.5);
  assert.equal(busyBetween({ busy: 5, total: 10 }, { busy: 5, total: 10 }), 0, 'no time passed');
});

test('memory in use on macOS is what programs hold, not the files the system caches', () => {
  const printed = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                4000.
Pages active:                            300000.
Pages inactive:                          290000.
Pages speculative:                         5000.
Pages throttled:                              0.
Pages wired down:                         90000.
Pages purgeable:                          10000.
"Translation faults":                 900000000.
File-backed pages:                       200000.
Anonymous pages:                         395000.
Pages stored in compressor:              300000.
Pages occupied by compressor:            100000.
`;
  assert.equal(usedByVmStat(printed), (395000 - 10000 + 90000 + 100000) * 16384);
  assert.equal(usedByVmStat(''), null);
});

test('a worker measures itself and hands it to the host, often while a screen shows the wall and seldom else, until it is stopped', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls: Record<string, unknown>[] = [];
  let showing = true;
  const context = {
    applicationId: 'live-wall',
    currentWorker: { id: 'studio' },
    methods: { call: async (_application: string, _method: string, input: Record<string, unknown>) => { calls.push(input); return { ok: true, value: { showing } }; } },
  } as unknown as DaemonContext;
  const passed = async (milliseconds: number): Promise<number> => {
    t.mock.timers.tick(milliseconds);
    await new Promise((done) => setImmediate(done));
    return calls.length;
  };
  const stop = startMeasuring(context);
  assert.equal(await passed(1_000), 1);
  const { workerId, processor, memory } = calls[0] as { workerId: string; processor: number; memory: number };
  assert.equal(workerId, 'studio');
  assert.ok(processor >= 0 && processor <= 1 && memory > 0 && memory <= 1);
  showing = false;
  assert.equal(await passed(2_000), 2);
  assert.equal(await passed(2_000), 2);
  assert.equal(await passed(8_000), 3);
  stop();
  assert.equal(await passed(60_000), 3);
});
