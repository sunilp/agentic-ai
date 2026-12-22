import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';
import { STEPS, stepByN } from '~/data/governance-path';
import { byLayer, bySlug, ENTRIES, type Layer } from '~/data/pattern-language';
import { isFree } from '~/lib/book';
import { COURSE_TITLE } from '~/lib/course';
import { byStanding, standing } from '~/lib/evidence';
import { lessons, upcoming } from './course/_lessons';

// Generated llms.txt: a curated, link-first index of the Lab for LLMs and
// answer engines. Built from the content collections so it never goes stale.
export async function GET(context: APIContext) {
  const base = (context.site?.toString() ?? 'https://agenticlab.sunilprakash.com/').replace(/\/$/, '');

  const [chapters, fieldNotes, signal, recipes, labs, architecture, patternEssays, governanceEssays, evidence, projects] = await Promise.all([
    getCollection('chapters'),
    getCollection('fieldNotes'),
    getCollection('signal'),
    getCollection('recipes'),
    getCollection('labs'),
    getCollection('architecture'),
    getCollection('patterns'),
    getCollection('governance'),
    getCollection('evidence'),
    getCollection('projects'),
  ]);

  const byDateDesc = (a: any, b: any) =>
    (b.data.date?.getTime?.() ?? 0) - (a.data.date?.getTime?.() ?? 0);
  const blurb = (d: any) => d.description ?? d.dek ?? '';
  const line = (e: any, path: string) =>
    `- [${String(e.data.id).toUpperCase()}: ${e.data.title}](${base}/${path}/${e.id}/): ${blurb(e.data)}`;

  const fn = [...fieldNotes].sort(byDateDesc).map((e) => line(e, 'field-notes')).join('\n');
  const sg = [...signal].sort(byDateDesc).map((e) => line(e, 'signal')).join('\n');
  const rc = [...recipes].map((e) => line(e, 'recipes')).join('\n');
  const lab = [...labs].sort(byDateDesc).map((e) => line(e, 'labs')).join('\n');
  const arch = [...architecture]
    .filter((e) => e.data.status !== 'draft')
    .sort((a, b) => a.data.order - b.data.order)
    .map((e) => line(e, 'architecture'))
    .join('\n');
  const ch = [...chapters]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => `- [${e.data.title}](${base}/book/${e.id}/)${isFree(e) ? '' : ' (preview)'}: ${e.data.description ?? ''}`)
    .join('\n');
  const course = lessons.filter((l) => !upcoming(l)).map((l) => `- [Lesson ${l.n}: ${l.title}](${base}${l.href}): ${l.summary}`).join('\n');
  const ev = [...evidence].sort(byStanding).map((e) => `- [${e.data.title}](${base}/evidence/${e.id}/) (${standing(e.data)}): ${e.data.description}`).join('\n');
  const pr = [...projects].sort((a, b) => a.data.title.localeCompare(b.data.title)).map((e) => `- [${e.data.title}](${base}/projects/${e.id}/): ${e.data.tagline}`).join('\n');

  // Essays exist for both patterns and anti-patterns (~26 total); link only entries
  // that have a published page, same guard as /patterns/index.astro.
  const essaySlugs = new Set(patternEssays.map((e) => e.id));
  const patternLink = (e: { slug: string; name: string }) =>
    essaySlugs.has(e.slug) ? `[${e.name}](${base}/patterns/${e.slug}/)` : e.name;

  const LAYER_LABEL: Record<Layer, string> = { capability: 'Capability', control: 'Control', evidence: 'Evidence' };
  const patterns = (['capability', 'control', 'evidence'] as const)
    .map((layer) => {
      const items = byLayer(layer)
        .filter((e) => e.kind === 'pattern')
        .map((e) => `- ${patternLink(e)}: ${e.oneLine}`)
        .join('\n');
      return `### ${LAYER_LABEL[layer]}\n${items}`;
    })
    .join('\n\n');

  // Anti-patterns are named failures, never recommendations. Kept out of the
  // capability/control/evidence lists above and given their own labelled section,
  // mirroring /patterns/index.astro, so an answer engine cannot quote one back as
  // a pattern this site endorses.
  const antiPatterns = ENTRIES.filter((e) => e.kind === 'anti-pattern')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => {
      const replacement = e.replacedBy ? bySlug(e.replacedBy) : undefined;
      const replacedBy = replacement ? ` Replaced by ${patternLink(replacement)}.` : '';
      return `- ${patternLink(e)}: ${e.oneLine}${replacedBy}`;
    })
    .join('\n');

  const govWritten = new Set(governanceEssays.filter((e) => e.data.status !== 'draft').map((e) => e.id));
  const governance = STEPS.map((s) => {
    const name = govWritten.has(s.slug) ? `[Step ${s.n}: ${s.title}](${base}/governance/${s.slug}/)` : `Step ${s.n}: ${s.title}`;
    const rests = s.n === 22 ? 'every step' : s.restsOn.length ? s.restsOn.map((n) => `${n} ${stepByN(n)!.short}`).join(', ') : 'nothing';
    const named = (kind: string) => s.patterns.filter((p) => bySlug(p)?.kind === kind).join(', ');
    const pats = `${named('pattern') && ` Patterns: ${named('pattern')}.`}${named('anti-pattern') && ` Anti-patterns to avoid: ${named('anti-pattern')}.`}`;
    return `- ${name}. Done when: ${s.doneWhen} Rests on: ${rests}.${pats}`;
  }).join('\n');

  const body = `# Agent Engineering Lab

> A working publication on building AI agents that hold up in production, by Sunil Prakash. It has a book, a catalogue of named patterns, a 22-step AI governance guide, architecture blueprints, experiments with published results, and a free video course.

- [The site](${base}/)
- One page as Markdown: add index.md to its address, for example ${base}/governance/index.md
- Governance, blueprints, patterns, field notes, signals, recipes, labs, evidence and course in one file: ${base}/llms-full.txt
- RSS: ${base}/rss.xml
- The book, "Agentic AI for Serious Engineers" (the canonical reference): https://www.amazon.com/dp/B0GVG6848F

## What this is

The Lab is a layered editorial system. The book is the canonical reference. Four ongoing streams sit alongside it: Field Notes are observations from inside the work, Signals are commentary on the discourse around agent engineering, Recipes are buildable-in-an-afternoon walkthroughs with verified code, and Lab Notes are empirical experiments with measured results. Evidence, Patterns, and Projects are reference material. A free video course teaches the same ground from the beginning.

## AI governance, from scratch

One opinionated path from no AI governance to running it across many teams, built on the open AI governance framework (https://github.com/sunilp/ai-governance-framework, v2.5.0). Every step rests only on earlier steps.
${governance}

[All steps](${base}/governance/)

## Architecture blueprints
${arch}

[All blueprints](${base}/architecture/)

## Patterns
${patterns}

### Anti-patterns (do not use)

Named failures, not recommendations. Each one names the pattern that replaces it.
${antiPatterns}

[The whole catalogue](${base}/patterns/)

## Field Notes
${fn}

[All field notes](${base}/field-notes/)

## Signals
${sg}

[All signals](${base}/signal/)

## Recipes
${rc}

[All recipes](${base}/recipes/)

## Lab Notes
${lab}

[All labs](${base}/labs/)

## Evidence
${ev}

[All the evidence](${base}/evidence/)

## Course

${COURSE_TITLE}, a free video course.
${course}

[The course](${base}/course/)

## The book

Chapters marked preview are complete only in the book.
${ch}

[About the book](${base}/book/)

## Projects from the book
${pr}

[All projects](${base}/projects/)

## Navigation

- [Start here](${base}/start/)
- [Topics](${base}/topics/): the same work, sorted by question
- [Glossary](${base}/glossary/)
- [Videos](${base}/videos/)
- [Manifesto](${base}/manifesto/)
- [About](${base}/about/)

## Voice and audience

Written for backend engineers, platform engineers, staff-plus engineers, architects, and technical leads building AI systems for production. The work favors opinionated engineering judgment, named failure modes, working code, restraint over breadth, and evidence over hype.

## Author

Sunil Prakash, an engineering leader and researcher focused on enterprise AI systems, agent identity, and production agent architecture. Profile: https://sunilprakash.com
`;

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
