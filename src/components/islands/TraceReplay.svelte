<script lang="ts">
  /**
   * TraceReplay: recorded agent runs, played back on the Bench.
   * User picks a sample query chip; the trace JSON loads from /trace-replay/;
   * the response is replayed token-by-token. No live agent invocation.
   * Svelte 5 runes API.
   */

  interface TraceChip {
    id: string;
    label: string;
    file: string;
  }

  interface TraceSession {
    sessionId: string;
    model: string;
    query: string;
    response: string;
    totalTokens: number;
    totalCost: number;
    trace: Array<{
      step: number;
      type: 'tool_call' | 'tool_result' | 'reasoning';
      content: string;
    }>;
  }

  let { manifestUrl = '/trace-replay/manifest.json' }: { manifestUrl?: string } = $props();

  // Resolve session files relative to the manifest's directory so a caller can
  // override manifestUrl to point at a different trace-replay folder and have
  // chips load from there.
  const sessionsBase = manifestUrl.replace(/[^/]*$/, '');

  let chips = $state<TraceChip[]>([]);
  let active = $state<string | null>(null);
  let session = $state<TraceSession | null>(null);
  let replayedText = $state('');
  let replayProgress = $state(0);
  let loading = $state(false);

  // Load manifest on mount
  $effect(() => {
    fetch(manifestUrl)
      .then((r) => r.json())
      .then((m: { chips: TraceChip[] }) => {
        chips = m.chips;
      })
      .catch((e) => console.error('TraceReplay: manifest load failed', e));
  });

  // Replay engine
  async function playSession(chip: TraceChip) {
    active = chip.id;
    loading = true;
    session = null;
    replayedText = '';
    replayProgress = 0;

    try {
      const r = await fetch(`${sessionsBase}${chip.file}`);
      const data: TraceSession = await r.json();
      loading = false;
      session = data;

      // Token-by-token replay at ~25 tokens/sec
      const chars = data.response;
      const chunkSize = 3;
      const intervalMs = 24;
      for (let i = 0; i <= chars.length; i += chunkSize) {
        replayedText = chars.slice(0, i);
        replayProgress = i / chars.length;
        await new Promise((res) => setTimeout(res, intervalMs));
        if (active !== chip.id) return; // user clicked a different chip
      }
      replayedText = chars;
      replayProgress = 1;
    } catch (e) {
      console.error('TraceReplay: session load failed', e);
      loading = false;
    }
  }

  function reset() {
    active = null;
    session = null;
    replayedText = '';
    replayProgress = 0;
  }
</script>

<section class="trace-replay">
  <header class="trace-replay__header">
    <div class="trace-replay__label">Try the agent, with recorded sessions</div>
    {#if active}
      <button class="trace-replay__reset" onclick={reset}>Pick another</button>
    {/if}
  </header>

  {#if !active}
    <div class="trace-replay__chips">
      {#each chips as chip}
        <button class="trace-replay__chip" onclick={() => playSession(chip)}>
          {chip.label}
        </button>
      {/each}
      {#if chips.length === 0}
        <span class="trace-replay__chips-empty">Loading sample sessions…</span>
      {/if}
    </div>
  {:else}
    <div class="trace-replay__session">
      <div class="trace-replay__query">{chips.find((c) => c.id === active)?.label}</div>
      {#if loading}
        <div class="trace-replay__loading">…</div>
      {:else if session}
        <pre class="trace-replay__response">{replayedText}<span class="trace-replay__cursor" class:trace-replay__cursor--blink={replayProgress < 1}></span></pre>
        {#if replayProgress === 1}
          <footer class="trace-replay__footer">
            <span class="trace-replay__cost">${session.totalCost.toFixed(4)}, {session.totalTokens} tokens, {session.model}</span>
          </footer>
        {/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  .trace-replay { margin: var(--space-6) 0; background: var(--white); border: 1px solid var(--line); font-size: 17px; line-height: 1.5; }
  .trace-replay__header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 14px clamp(16px, 2vw, 28px); background: var(--sky); }
  .trace-replay__label { font-family: var(--font-display); font-size: 22px; line-height: 1.3; }
  .trace-replay__reset { padding: 0; background: none; border: 0; color: var(--ink); font: inherit; text-decoration: underline 1px var(--accent); text-underline-offset: 4px; cursor: pointer; }
  .trace-replay__reset:hover { color: var(--accent); }

  .trace-replay__chips { padding: 6px clamp(16px, 2vw, 28px); }
  .trace-replay__chip { display: block; width: 100%; padding: 15px 0; background: none; border: 0; color: var(--ink); font: inherit; font-size: 19px; line-height: 1.4; text-align: left; cursor: pointer; }
  .trace-replay__chip + .trace-replay__chip { border-top: 1px solid var(--line); }
  .trace-replay__chip:hover { color: var(--accent); }
  .trace-replay__chip:focus-visible, .trace-replay__reset:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .trace-replay__chips-empty { display: block; padding: 12px 0; }

  .trace-replay__session { padding: clamp(18px, 2vw, 28px); }
  .trace-replay__query { font-family: var(--font-display); font-size: 24px; line-height: 1.3; }
  .trace-replay__loading { margin-top: 16px; }
  .trace-replay__response { min-height: 100px; max-width: 700px; margin: 16px 0 0; padding: 0; background: none; border: 0; color: var(--ink); font: inherit; font-size: 18px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  .trace-replay__cursor { display: inline-block; width: 8px; height: 16px; margin-left: 2px; background: var(--accent); vertical-align: text-bottom; }
  .trace-replay__cursor--blink { animation: trace-cursor 800ms infinite; }
  @keyframes trace-cursor { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
  .trace-replay__footer { margin-top: 16px; }
  @media (prefers-reduced-motion: reduce) { .trace-replay__cursor--blink { animation: none; } }
</style>
