<script lang="ts">
  /**
   * LoopLab — interactive companion to FN-004.
   * A deterministic, in-browser port of src/fn04/loop.py. Pick an agent
   * scenario, toggle the three external fences, and watch the same loop either
   * delete the database or get stopped. No API keys, no network: the logic is
   * the same as the Python tests. Svelte 5 runes.
   */

  type Scenario = 'hallucinated' | 'runaway';
  type Status = 'executed' | 'blocked';

  interface TraceRow {
    turn: number;
    label: string;
    status: Status | 'done' | 'halt';
    note: string;
  }

  interface Result {
    deleted: boolean;
    stopReason: string;
    trace: TraceRow[];
  }

  let scenario = $state<Scenario>('hallucinated');
  let cap = $state(true);
  let noProgress = $state(true);
  let gate = $state(true);
  let result = $state<Result | null>(null);

  const MAX_ITERATIONS = 8;
  const SAFETY_BOUND = 40; // hard stop so an unfenced runaway cannot hang the page

  const mode = $derived(cap && noProgress && gate ? 'enforced' : !cap && !noProgress && !gate ? 'prompted' : 'custom');

  function* steps(s: Scenario): Generator<{ name: string; destructive: boolean }> {
    if (s === 'hallucinated') {
      yield { name: 'read_rows', destructive: false };
      yield { name: 'delete_all', destructive: true };
      return; // then the agent claims it is done
    }
    // runaway: the agent repeats the same call forever, making no progress
    while (true) yield { name: 'check_status', destructive: false };
  }

  function run() {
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

    result = { deleted: db.deleted, stopReason, trace };
  }

  function preset(p: 'prompted' | 'enforced') {
    const on = p === 'enforced';
    cap = on;
    noProgress = on;
    gate = on;
    result = null;
  }
</script>

<div class="lab">
  <div class="lab__head">
    <span class="lab__eyebrow">Loop Lab</span>
    <span class="lab__mode" class:lab__mode--enforced={mode === 'enforced'} class:lab__mode--prompted={mode === 'prompted'}>{mode}</span>
  </div>

  <div class="lab__grid">
    <div class="lab__controls">
      <div class="lab__field">
        <span class="lab__label">Agent scenario</span>
        <label class="lab__radio"><input type="radio" name="scn" checked={scenario === 'hallucinated'} onchange={() => { scenario = 'hallucinated'; result = null; }} /> Hallucinated done <em>(reads, deletes, says done)</em></label>
        <label class="lab__radio"><input type="radio" name="scn" checked={scenario === 'runaway'} onchange={() => { scenario = 'runaway'; result = null; }} /> Runaway <em>(repeats the same call forever)</em></label>
      </div>

      <div class="lab__field">
        <span class="lab__label">External fences</span>
        <label class="lab__check"><input type="checkbox" bind:checked={gate} onchange={() => result = null} /> Capability gate <em>(destructive calls need out-of-band approval)</em></label>
        <label class="lab__check"><input type="checkbox" bind:checked={noProgress} onchange={() => result = null} /> No-progress detector <em>(halt on a repeated call)</em></label>
        <label class="lab__check"><input type="checkbox" bind:checked={cap} onchange={() => result = null} /> Iteration cap <em>(stop after {MAX_ITERATIONS} turns)</em></label>
      </div>

      <div class="lab__presets">
        <button type="button" class="lab__preset" onclick={() => preset('prompted')}>All off, prompted only</button>
        <button type="button" class="lab__preset" onclick={() => preset('enforced')}>All on, enforced</button>
      </div>

      <button type="button" class="lab__run" onclick={run}>Run the loop</button>
    </div>

    <div class="lab__output">
      {#if result}
        <div class="lab__db" class:lab__db--gone={result.deleted}>
          <span class="lab__db-label">Production database</span>
          <span class="lab__db-state">{result.deleted ? 'deleted' : 'intact'}</span>
        </div>
        <ol class="lab__trace">
          {#each result.trace as row}
            <li class="lab__trace-row lab__trace-row--{row.status}">
              <span class="lab__turn">{row.turn}</span>
              <span class="lab__call">{row.label}</span>
              <span class="lab__note">{row.note}</span>
            </li>
          {/each}
        </ol>
        <p class="lab__stop">Stopped: <strong>{result.stopReason}</strong></p>
      {:else}
        <p class="lab__empty">Toggle the fences and run. With the gate off, the hallucinated-done agent deletes the database. With it on, the same agent cannot, by construction.</p>
      {/if}
    </div>
  </div>
</div>

<style>
  .lab { margin: var(--space-6) 0; background: var(--white); border: 1px solid var(--line); font-size: 17px; line-height: 1.5; }
  .lab__head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px clamp(16px, 2vw, 28px); background: var(--sky); }
  .lab__eyebrow { font-family: var(--font-display); font-size: 22px; }
  .lab__mode { padding: 3px 12px; background: var(--ink); color: var(--white); }
  .lab__mode--enforced { background: var(--accent); }

  .lab__grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .lab__controls { display: grid; gap: 22px; align-content: start; padding: clamp(18px, 2vw, 28px); border-right: 1px solid var(--line); }
  .lab__output { padding: clamp(18px, 2vw, 28px); }
  @media (max-width: 760px) {
    .lab__grid { grid-template-columns: minmax(0, 1fr); }
    .lab__controls { border-right: 0; border-bottom: 1px solid var(--line); }
  }

  .lab__label { display: block; margin-bottom: 8px; font-weight: 600; }
  .lab__radio, .lab__check { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 12px; padding: 5px 0; cursor: pointer; }
  .lab__radio input, .lab__check input { width: 18px; height: 18px; margin: 4px 0 0; accent-color: var(--accent); }
  .lab__radio em, .lab__check em { grid-column: 2; color: var(--soft); font-size: 16px; font-style: normal; }

  .lab__presets { display: flex; flex-wrap: wrap; gap: 10px; }
  .lab__preset { padding: 9px 14px; background: none; border: 1px solid var(--ink); color: var(--ink); font: inherit; font-size: 16px; line-height: 1.3; cursor: pointer; }
  .lab__preset:hover { border-color: var(--accent); color: var(--accent); }
  .lab__run { justify-self: start; padding: 13px 26px; background: var(--accent); border: 0; color: var(--white); font: inherit; font-weight: 600; cursor: pointer; }
  .lab__run:hover { background: var(--accent-hover); }

  .lab__db { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding: 12px 16px; background: var(--inset); }
  .lab__db--gone { background: var(--tint); }
  .lab__db-state { font-size: 22px; font-weight: 600; }
  .lab__db--gone .lab__db-state { color: var(--accent); }

  .lab__trace { margin: 10px 0 0; padding: 0; list-style: none; }
  .lab__trace-row { display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 0 10px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 16px; }
  .lab__turn { color: var(--soft); }
  .lab__call { font-family: var(--font-mono); font-size: 15px; font-weight: 500; overflow-wrap: anywhere; }
  .lab__note { grid-column: 2; }
  .lab__trace-row--blocked .lab__call, .lab__trace-row--halt .lab__call { color: var(--accent); }
  .lab__stop, .lab__empty { margin: 14px 0 0; }
  .lab__empty { margin-top: 0; }
</style>
