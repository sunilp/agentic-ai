<script lang="ts">
  /**
   * LoopLab — interactive companion to FN-004.
   * Pick what the agent does, switch the three external fences, and watch the
   * same loop delete the database or get stopped. The rules are in src/lib/loop-lab.ts.
   */

  import { MAX_ITERATIONS, runLoop, type Result, type Scenario } from '~/lib/loop-lab';

  // Everything off at first, so the first run shows what goes wrong.
  let scenario = $state<Scenario>('hallucinated');
  let cap = $state(false);
  let noProgress = $state(false);
  let gate = $state(false);
  let result = $state<Result | null>(null);

  const mode = $derived(cap && noProgress && gate ? 'enforced' : !cap && !noProgress && !gate ? 'prompted' : 'custom');

  const SAYS = { prompted: 'all fences off', custom: 'some fences on', enforced: 'all fences on' };

  function run() {
    result = runLoop(scenario, { gate, noProgress, cap });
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
    <span class="lab__mode" class:lab__mode--enforced={mode === 'enforced'} class:lab__mode--prompted={mode === 'prompted'}>{SAYS[mode]}</span>
  </div>

  <div class="lab__grid">
    <div class="lab__controls">
      <fieldset class="lab__field">
        <legend class="lab__label">Agent scenario</legend>
        <label class="lab__radio"><input type="radio" name="scn" checked={scenario === 'hallucinated'} onchange={() => { scenario = 'hallucinated'; result = null; }} /> Hallucinated done <em>(reads, deletes, says done)</em></label>
        <label class="lab__radio"><input type="radio" name="scn" checked={scenario === 'runaway'} onchange={() => { scenario = 'runaway'; result = null; }} /> Runaway <em>(repeats the same call forever)</em></label>
      </fieldset>

      <fieldset class="lab__field">
        <legend class="lab__label">External fences</legend>
        <label class="lab__check"><input type="checkbox" bind:checked={gate} onchange={() => result = null} /> Capability gate <em>(destructive calls need out-of-band approval)</em></label>
        <label class="lab__check"><input type="checkbox" bind:checked={noProgress} onchange={() => result = null} /> No-progress detector <em>(halt on a repeated call)</em></label>
        <label class="lab__check"><input type="checkbox" bind:checked={cap} onchange={() => result = null} /> Iteration cap <em>(stop after {MAX_ITERATIONS} turns)</em></label>
      </fieldset>

      <div class="lab__presets">
        <button type="button" class="lab__preset" onclick={() => preset('prompted')}>All off, prompted only</button>
        <button type="button" class="lab__preset" onclick={() => preset('enforced')}>All on, enforced</button>
      </div>

      <button type="button" class="lab__run" onclick={run}>Run the loop</button>
    </div>

    <div class="lab__output">
      <!-- Only the outcome is read out. The steps below can be forty lines. -->
      <div role="status">
        {#if result}
          <div class="lab__db" class:lab__db--gone={result.deleted}>
            <span class="lab__db-label">Production database</span>
            <span class="lab__db-state">{result.deleted ? 'deleted' : 'intact'}</span>
          </div>
          <p class="lab__stop">Stopped: <strong>{result.stopReason}</strong></p>
        {/if}
      </div>
      {#if result}
        <ol class="lab__trace">
          {#each result.trace as row}
            <li class="lab__trace-row lab__trace-row--{row.status}">
              <span class="lab__turn">{row.turn}</span>
              <span class="lab__call">{row.label}</span>
              <span class="lab__note">{row.note}</span>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="lab__empty">Press Run the loop. Then switch on a fence and run it again.</p>
      {/if}
    </div>
  </div>
</div>

<style>
  .lab { container-type: inline-size; margin: var(--space-6) 0; background: var(--white); border: 1px solid var(--line); font-size: 17px; line-height: 1.5; }
  .lab__head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px clamp(16px, 2vw, 28px); background: var(--sky); }
  .lab__eyebrow { font-family: var(--font-display); font-size: 22px; }
  .lab__mode { padding: 3px 12px; background: var(--ink); color: var(--white); }
  .lab__mode--enforced { background: var(--accent); }

  .lab__grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .lab__controls { display: grid; gap: 22px; align-content: start; padding: clamp(18px, 2vw, 28px); border-right: 1px solid var(--line); }
  .lab__output { padding: clamp(18px, 2vw, 28px); }
  @container (max-width: 660px) {
    .lab__grid { grid-template-columns: minmax(0, 1fr); }
    .lab__controls { border-right: 0; border-bottom: 1px solid var(--line); }
  }

  .lab__field { min-width: 0; margin: 0; padding: 0; border: 0; }
  .lab__label { display: block; margin-bottom: 8px; padding: 0; font-weight: 600; }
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
