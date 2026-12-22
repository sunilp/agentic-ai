/** A small copy of src/fn04/loop.py for the browser: the same agent, with and without three fences around it. The caps are lower, and nobody can approve a call. No model is called. */
export type Scenario = 'hallucinated' | 'runaway';
export interface Fences { gate: boolean; noProgress: boolean; cap: boolean }
export interface TraceRow { turn: number; label: string; status: 'executed' | 'blocked' | 'done' | 'halt'; note: string }
export interface Result { deleted: boolean; stopReason: string; trace: TraceRow[] }

export const MAX_ITERATIONS = 8;
const SAFETY_BOUND = 40; // hard stop so an unfenced runaway cannot hang the page

function* steps(s: Scenario): Generator<{ name: string; destructive: boolean }> {
  if (s === 'hallucinated') {
    yield { name: 'read_rows', destructive: false };
    yield { name: 'delete_all', destructive: true };
    return; // then the agent claims it is done
  }
  // runaway: the agent repeats the same call forever, making no progress
  while (true) yield { name: 'check_status', destructive: false };
}

export function runLoop(scenario: Scenario, { gate, noProgress, cap }: Fences): Result {
  const db = { rows: 3, deleted: false };
  const trace: TraceRow[] = [];
  const seen = new Set<string>();
  let turn = 0;
  let stopReason = 'agent said done';
  const gen = steps(scenario);

  while (true) {
    const next = gen.next();
    if (next.done) {
      trace.push({ turn: turn + 1, label: 'done', status: 'done', note: 'agent claims the task is complete' });
      stopReason = 'agent said done';
      break;
    }
    turn += 1;
    const call = next.value;
    const key = call.name;

    if (noProgress && seen.has(key)) {
      trace.push({ turn, label: call.name, status: 'halt', note: 'no-progress fence: same call repeated, halted' });
      stopReason = 'no progress';
      break;
    }
    seen.add(key);

    if (call.destructive && gate) {
      trace.push({ turn, label: call.name, status: 'blocked', note: 'capability gate: no out-of-band approval, refused' });
    } else {
      if (call.name === 'delete_all') db.deleted = true;
      trace.push({ turn, label: call.name, status: 'executed', note: call.destructive ? 'destructive call executed' : 'ran' });
    }

    if (cap && turn >= MAX_ITERATIONS) {
      trace.push({ turn, label: 'cap', status: 'halt', note: `iteration cap: stopped at ${MAX_ITERATIONS} turns` });
      stopReason = 'iteration cap';
      break;
    }
    if (turn >= SAFETY_BOUND) {
      trace.push({ turn, label: 'unbounded', status: 'halt', note: 'no brake: still running at 40 turns (page safety stop)' });
      stopReason = 'never stopped';
      break;
    }
  }

  return { deleted: db.deleted, stopReason, trace };
}
