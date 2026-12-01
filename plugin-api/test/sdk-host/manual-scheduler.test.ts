import { describe, expect, it } from 'vitest';
import { createManualScheduler } from './manual-scheduler';

describe('manual scheduler', () => {
  it('runs timers in time order, equal times in the order they were set, and timers they set', () => {
    const { scheduler, advance, now } = createManualScheduler();
    const ran: string[] = [];
    scheduler.setTimeout(() => ran.push('b'), 20);
    scheduler.setTimeout(() => ran.push('a'), 10);
    scheduler.setTimeout(() => ran.push('c'), 20);
    scheduler.setTimeout(() => {
      ran.push('d');
      scheduler.setTimeout(() => ran.push('e'), 5);
    }, 20);
    const cleared = scheduler.setTimeout(() => ran.push('x'), 15);
    scheduler.clearTimeout(cleared);
    advance(24);
    expect(ran).toEqual(['a', 'b', 'c', 'd']);
    expect(now()).toBe(24);
    advance(1);
    expect(ran).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
