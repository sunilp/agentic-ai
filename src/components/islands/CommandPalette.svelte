<script lang="ts">
  /**
   * CommandPalette — Cmd+K Pagefind-powered fuzzy search.
   * Mounted globally via PageLayout. Slides in from top with backdrop blur.
   * Svelte 5 runes API.
   */

  interface SearchResult {
    url: string;
    title: string;
    excerpt: string;
  }

  let isOpen = $state(false);
  let query = $state('');
  let results = $state<SearchResult[]>([]);
  let activeIdx = $state(0);
  let pagefindLoaded = $state(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pagefind: any = null;

  // Lazy-load Pagefind only when the palette is first opened.
  async function loadPagefind() {
    if (pagefindLoaded) return;
    try {
      pagefind = await import(/* @vite-ignore */ '/pagefind/pagefind.js');
      pagefindLoaded = true;
    } catch (e) {
      console.error('CommandPalette: Pagefind load failed', e);
    }
  }

  async function runSearch() {
    if (!query.trim() || !pagefind) {
      results = [];
      return;
    }
    try {
      const r = await pagefind.search(query);
      const top10 = r.results.slice(0, 10);
      // Pagefind keeps the page title under meta.title, not at the top level.
      type Raw = { url: string; excerpt: string; meta?: { title?: string } };
      const datas: Raw[] = await Promise.all(top10.map((x: { data: () => Promise<Raw> }) => x.data()));
      results = datas.map((d) => ({ url: d.url, excerpt: d.excerpt, title: d.meta?.title ?? d.url }));
      activeIdx = 0;
    } catch (e) {
      console.error('CommandPalette: search failed', e);
    }
  }

  function open() {
    delete document.documentElement.dataset.searchPending;
    isOpen = true;
    loadPagefind();
    setTimeout(() => {
      document.getElementById('cmdk-input')?.focus();
    }, 50);
  }

  function close() {
    isOpen = false;
    query = '';
    results = [];
  }

  function onKey(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      if (isOpen) close();
      else open();
      return;
    }
    if (!isOpen) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length === 0) return;
      activeIdx = Math.min(activeIdx + 1, results.length - 1);
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length === 0) return;
      activeIdx = Math.max(activeIdx - 1, 0);
    }
    if (e.key === 'Enter' && results[activeIdx]) {
      window.location.href = results[activeIdx].url;
    }
  }

  $effect(() => {
    document.addEventListener('keydown', onKey);
    // The Search button in TopNav opens the palette with this event.
    window.addEventListener('lab:open-search', open);
    if ('searchPending' in document.documentElement.dataset) open();
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('lab:open-search', open);
    };
  });

  $effect(() => {
    // Re-run when the query changes or Pagefind finishes loading.
    if (isOpen && pagefindLoaded) { query; runSearch(); }
  });
</script>

{#if isOpen}
  <div class="cmdk" role="dialog" aria-modal="true" aria-label="Search">
    <div class="cmdk__backdrop" onclick={close} role="presentation"></div>
    <div class="cmdk__panel">
      <input
        id="cmdk-input"
        type="search"
        placeholder="Search the Lab…"
        bind:value={query}
        class="cmdk__input"
        autocomplete="off"
      />
      {#if results.length > 0}
        <ul class="cmdk__results">
          {#each results as r, i}
            <li class:cmdk__result--active={i === activeIdx}>
              <a href={r.url} class="cmdk__result">
                <div class="cmdk__result-title">{r.title}</div>
                <div class="cmdk__result-excerpt">{@html r.excerpt}</div>
              </a>
            </li>
          {/each}
        </ul>
      {:else if query.length > 0 && pagefindLoaded}
        <p class="cmdk__empty">No results.</p>
      {:else if !pagefindLoaded}
        <p class="cmdk__empty">Loading search…</p>
      {:else}
        <p class="cmdk__empty">Type to search field notes, patterns, blueprints and the governance guide.</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .cmdk {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 12vh;
  }

  .cmdk__backdrop {
    position: absolute;
    inset: 0;
    background: rgb(23 48 31 / 0.4);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    animation: cmdk-fade 200ms ease-out;
  }

  .cmdk__panel {
    position: relative;
    width: 100%;
    max-width: 680px;
    margin: 0 24px;
    background: var(--page);
    border-radius: var(--radius-md);
    box-shadow: 0 16px 48px rgb(23 48 31 / 0.2);
    overflow: hidden;
    animation: cmdk-slide 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  @keyframes cmdk-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @keyframes cmdk-slide {
    from { opacity: 0; transform: translateY(-12px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .cmdk__input::-webkit-search-cancel-button { filter: grayscale(1); cursor: pointer; }

  .cmdk__input {
    width: 100%;
    padding: 20px 24px;
    border: 0;
    background: transparent;
    font-family: var(--font-body, system-ui);
    font-size: 18px;
    color: var(--ink);
    border-bottom: 1px solid var(--line);
  }

  .cmdk__input:focus {
    outline: none;
  }

  .cmdk__results {
    list-style: none;
    margin: 0;
    padding: 8px 0;
    max-height: 60vh;
    overflow-y: auto;
  }

  .cmdk__result {
    display: block;
    padding: 12px 24px;
    color: var(--ink);
    text-decoration: none;
  }

  .cmdk__result--active .cmdk__result,
  .cmdk__result:hover {
    background: var(--inset);
  }

  .cmdk__result-title {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 16px;
    margin-bottom: 4px;
  }

  .cmdk__result-excerpt {
    font-size: var(--meta-3);
    line-height: 1.55;
    color: var(--soft);
  }

  .cmdk__result-excerpt :global(mark) {
    background: var(--accent-wash, rgb(163 15 88 / 0.15));
    color: var(--accent);
    font-weight: 500;
    padding: 0 1px;
  }

  .cmdk__empty {
    padding: 24px;
    color: var(--soft);
    font-style: italic;
    text-align: center;
    font-family: var(--font-body);
    font-size: var(--meta-3);
  }
</style>
