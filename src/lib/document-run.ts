import { readFileSync } from 'node:fs';

/**
 * The document agent's run of 10 November 2026, counted from its saved answers when the site is built.
 * No page types these numbers by hand.
 */
export const RUN = 'docs/proof/runs/ref-sonnet55-2026-11-v22';
export const REPEATS = 'docs/proof/runs/var-sonnet55-2026-11-v22';

interface Answer { case_id: string; answer: string; calls: unknown[]; repeat: number; escalated: boolean; cost_usd: number; latency_ms: number; score: { passed: boolean } }

export interface Setup {
  arm: string;
  name: string;
  asked: number;
  passed: number;
  /** Passed, and not flagged for a person. */
  passedAlone: number;
  flagged: number;
  /** Stopped by the relevance check, before any call to the model. */
  stopped: number;
  /** The 95 percent range of the share that passes. */
  range: [number, number];
  /** Average cost of a question, in US dollars. */
  cost: number;
  /** Time of the middle question, in milliseconds. */
  ms: number;
}

const NAMES: Record<string, string> = {
  workflow: 'Workflow',
  agent: 'Single agent',
  multi: 'Multi-agent',
  workflow_h: 'Workflow, hardened',
  agent_h: 'Single agent, hardened',
  workflow_h_ungated: 'Workflow, hardened, no relevance check',
  agent_h_ungated: 'Single agent, hardened, no relevance check',
};

// Split on the newline only: an answer may hold other line separators.
export const records = (dir: string, arm: string): Answer[] =>
  readFileSync(`${dir}/${arm}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** Wilson's 95 percent range. */
export function range(passed: number, asked: number): [number, number] {
  const z = 1.96, p = passed / asked, z2 = z * z / asked;
  const mid = p + z2 / 2, half = z * Math.sqrt(p * (1 - p) / asked + z2 / (4 * asked));
  return [(mid - half) / (1 + z2), (mid + half) / (1 + z2)];
}

/** The middle value, or the lower of the middle two, as in the run's own report. */
const middle = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length / 2) - 1];

const count = <T>(xs: T[], yes: (x: T) => boolean) => xs.filter(yes).length;

export const setups = (): Setup[] => Object.entries(NAMES).map(([arm, name]) => {
  const all = records(RUN, arm), passed = count(all, (a) => a.score.passed);
  return {
    arm, name, asked: all.length, passed,
    passedAlone: count(all, (a) => a.score.passed && !a.escalated),
    flagged: count(all, (a) => a.escalated),
    stopped: count(all, (a) => a.calls.length === 0),
    range: range(passed, all.length),
    cost: all.reduce((sum, a) => sum + a.cost_usd, 0) / all.length,
    ms: middle(all.map((a) => a.latency_ms)),
  };
});

/** The repeat runs: how many answers passed each time and, in all, how many were asked and how many were not flagged. */
export function repeats(arm: string): { passed: number[]; asked: number; unflagged: number } {
  const all = records(REPEATS, arm);
  const passed = [...new Set(all.map((a) => a.repeat))].sort((a, b) => a - b).map((r) => count(all, (a) => a.repeat === r && a.score.passed));
  return { passed, asked: all.length, unflagged: count(all, (a) => !a.escalated) };
}
