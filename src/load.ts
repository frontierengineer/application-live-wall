import { execFile } from 'node:child_process';
import os from 'node:os';
import type { DaemonContext } from '../../application';

// How hard this worker's machine is working, measured in the daemon that runs on every worker.

const WATCHED_MS = 2_000;
const UNWATCHED_MS = 10_000;

export interface ProcessorTime { busy: number; total: number }

export function processorTime(cpus: readonly Pick<os.CpuInfo, 'times'>[] = os.cpus()): ProcessorTime {
  let busy = 0;
  let total = 0;
  for (const { times } of cpus) {
    const all = times.user + times.nice + times.sys + times.irq + times.idle;
    total += all;
    busy += all - times.idle;
  }
  return { busy, total };
}

export function busyBetween(before: ProcessorTime, after: ProcessorTime): number {
  const total = after.total - before.total;
  return total <= 0 ? 0 : Math.min(1, Math.max(0, (after.busy - before.busy) / total));
}

// macOS counts the files it caches as memory in use, so what programs hold there is read from vm_stat: the pages that
// hold a program's own data, those wired down, and those the compressor takes.
export function usedByVmStat(printed: string): number | null {
  const pageBytes = Number(/page size of (\d+) bytes/.exec(printed)?.[1]);
  const pages = (name: string): number => Number(new RegExp(`^${name}:\\s+(\\d+)\\.`, 'm').exec(printed)?.[1]);
  const used = (pages('Anonymous pages') - pages('Pages purgeable') + pages('Pages wired down') + pages('Pages occupied by compressor')) * pageBytes;
  return Number.isFinite(used) && used > 0 ? used : null;
}

async function memoryUsed(): Promise<number> {
  const counted = os.totalmem() - os.freemem();
  if (os.platform() !== 'darwin') return counted;
  const printed = await new Promise<string>((done) => { execFile('vm_stat', { timeout: 2_000 }, (failed, stdout) => done(failed ? '' : stdout)); });
  return usedByVmStat(printed) ?? counted;
}

// Measures until stopped, and hands each measurement to the host: often while a screen shows the wall, seldom else.
export function startMeasuring(context: DaemonContext): () => void {
  let before = processorTime();
  let stopped = false;
  let timer = setTimeout(measure, 1_000);

  async function measure(): Promise<void> {
    const after = processorTime();
    const processor = busyBetween(before, after);
    before = after;
    const memoryBytes = os.totalmem();
    const memory = Math.min(1, (await memoryUsed()) / memoryBytes);
    const told = await context.methods.call<{ showing: boolean }>(context.applicationId, 'report-load', { workerId: context.currentWorker.id, processor, memory, memoryBytes });
    if (!stopped) timer = setTimeout(measure, told.ok && told.value.showing ? WATCHED_MS : UNWATCHED_MS);
  }

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
