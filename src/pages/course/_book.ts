/**
 * Which chapters of the book to read with each lesson (owner 2026-12-22: the link between the course and the book
 * chapters should be more visible). Free = the full chapter is on this site (Foundations and Chapter 1).
 * Chapter 2 builds document loading, chunking and retrieval, and Chapter 3 builds one task as a workflow and as a
 * bounded agent (Chapter 1 says so in its last section).
 */
export interface Reading { label: string; title: string; slug: string; free: boolean; why: string }

export const READING: Record<number, Reading[]> = {
  1: [
    { label: 'Foundations', title: 'How LLMs Actually Work', slug: '00a-how-llms-work', free: true, why: 'What the model in the middle does with your words.' },
    { label: 'Chapter 1', title: 'What "Agentic" Actually Means', slug: '01-what-agentic-means', free: true, why: 'The line between a workflow and an agent, in writing.' },
    { label: 'Chapter 3', title: 'Workflow First, Agent Second', slug: '03-workflow-first-agent-second', free: false, why: 'When to pick each shape, and what each one costs.' },
  ],
  2: [
    { label: 'Foundations', title: 'From API Calls to Tool Use', slug: '00b-api-to-tools', free: true, why: 'The model call and the first tool, step by step.' },
    { label: 'Foundations', title: 'Your First Agent, No Framework', slug: '00c-first-agent', free: true, why: 'An agent loop in plain Python, like the one you build here.' },
    { label: 'Chapter 2', title: 'Tools, Context, and the Agent Loop', slug: '02-tools-context-agent-loop', free: false, why: 'Tools as contracts, and what makes a loop work or fail.' },
  ],
  3: [
    { label: 'Chapter 1', title: 'What "Agentic" Actually Means', slug: '01-what-agentic-means', free: true, why: 'Why search, then write is a workflow, not an agent.' },
    { label: 'Chapter 2', title: 'Tools, Context, and the Agent Loop', slug: '02-tools-context-agent-loop', free: false, why: 'Loading, chunking and retrieving documents for the model.' },
    { label: 'Chapter 3', title: 'Workflow First, Agent Second', slug: '03-workflow-first-agent-second', free: false, why: 'One job built as a workflow and as a bounded agent.' },
  ],
  4: [
    { label: 'Foundations', title: 'Your First Agent, No Framework', slug: '00c-first-agent', free: true, why: 'The loop that starts from nothing every time you run it.' },
    { label: 'Chapter 12', title: 'Memory Management', slug: '12-memory-management', free: false, why: 'What to keep, what to let go, and what can go wrong with a note.' },
  ],
  5: [
    { label: 'Chapter 6', title: 'Evaluating and Hardening Agents', slug: '06-evaluating-and-hardening', free: false, why: 'Test sets, scoring, and tests that run again after every change.' },
    { label: 'Chapter 5', title: 'Human-in-the-Loop as Architecture', slug: '05-human-in-the-loop', free: false, why: 'When the agent should stop and ask a person.' },
  ],
};
