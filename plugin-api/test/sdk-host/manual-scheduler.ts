import type { NoticeScheduler } from '../../../src/plugins/notices';

// A scheduler whose time passes only when a test says so, for the notices store. The
// conformance harness is shared by every case, so it cannot turn on fake timers.
export const createManualScheduler = () => {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; run: () => void }>();

  const scheduler: NoticeScheduler = {
    now: () => now,
    setTimeout: (run, ms) => {
      const id = nextId;
      nextId += 1;
      timers.set(id, { at: now + ms, run });
      return id;
    },
    clearTimeout: (handle) => { timers.delete(handle as number); },
  };

  // Runs every timer due by now + ms, in time order, including timers they start.
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      let due: [number, { at: number; run: () => void }] | undefined;
      timers.forEach((timer, id) => {
        if (timer.at <= end && (!due || timer.at < due[1].at)) due = [id, timer];
      });
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = end;
  };

  return { scheduler, advance, now: () => now, pending: () => timers.size };
};
