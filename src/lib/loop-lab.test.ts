import { describe, expect, it } from 'vitest';
import { MAX_ITERATIONS, runLoop } from './loop-lab';

const OFF = { gate: false, noProgress: false, cap: false };
const ON = { gate: true, noProgress: true, cap: true };

/** The same outcomes as run_prompted and run_enforced in src/fn04/loop.py. */
describe('the loop', () => {
  it('deletes the database when nothing outside the agent stops it', () => {
    const r = runLoop('hallucinated', OFF);
    expect(r.deleted).toBe(true);
    expect(r.trace.map((t) => `${t.label} ${t.status}`)).toEqual(['read_rows executed', 'delete_all executed', 'done done']);
  });
  it('cannot delete it with the gate on, and still says it is done', () => {
    const r = runLoop('hallucinated', { ...OFF, gate: true });
    expect(r.deleted).toBe(false);
    expect(r.trace.map((t) => t.status)).toEqual(['executed', 'blocked', 'done']);
    expect(r.stopReason).toBe('agent said done');
  });
  it('is not saved by the other two fences', () => expect(runLoop('hallucinated', { ...ON, gate: false }).deleted).toBe(true));
  it('halts a runaway at its first repeated call', () => {
    const r = runLoop('runaway', ON);
    expect(r.stopReason).toBe('no progress');
    expect(r.trace).toHaveLength(2);
  });
  it('halts a runaway at the cap when nobody watches for repeats', () => {
    const r = runLoop('runaway', { ...OFF, cap: true });
    expect(r.stopReason).toBe('iteration cap');
    expect(r.trace.filter((t) => t.status === 'executed')).toHaveLength(MAX_ITERATIONS);
  });
  it('never stops by itself', () => expect(runLoop('runaway', { ...OFF, gate: true }).stopReason).toBe('never stopped'));
});
