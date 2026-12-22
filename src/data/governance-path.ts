/**
 * AI Governance, from Scratch: the path.
 *
 * Single source of truth for the guide's 22 steps. Essays live at
 * src/content/governance/<slug>.mdx and join on slug. A step with no essay
 * still appears on the hub, as text with no link.
 *
 * Spec: docs/superpowers/specs/2026-11-11-governance-guide-design.md, section 3.
 */

export type Part = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI' | 'Close';

export const PARTS: Part[] = ['I', 'II', 'III', 'IV', 'V', 'VI', 'Close'];

export const PART_LABEL: Record<Part, string> = {
  I: 'Foundations',
  II: 'People before process',
  III: 'Setting it up',
  IV: 'Responsible AI in depth',
  V: 'GenAI and agents',
  VI: 'Enterprise scale',
  Close: 'Close',
};

export interface Book {
  title: string;
  url?: string; // omitted for forthcoming books
  note: string;
}

export interface Step {
  n: number;
  slug: string;
  part: Part;
  title: string; // the instruction
  short: string; // the machine label
  checklist: { item: string; response: string };
  doneWhen: string;
  doneWhenSmall?: string;
  /** What keeps the step done after the first pass. Written with each essay. */
  keptWhen?: string;
  keptWhenSmall?: string;
  /** Who runs the working session for this step and what goes in and comes out. Written with each essay. */
  session?: { lead: string; leadSmall?: string; with: string; withSmall?: string; bring: string; leave: string };
  restsOn: number[];
  patterns: string[]; // pattern-language slugs
  deepDive: string[];
  call: string;
  kit: string[]; // framework repo paths at FRAMEWORK_TAG
  book?: Book;
  related: string[]; // architecture collection ids (filenames)
}

/** What the published steps add up to, and what comes next. Update with each release. */
export const RELEASE = {
  covers: 'your purpose, mandate, policy, register and risk tiers, the habits that get them followed, the owners, gates, evidence and operations that run them, the tests that hold each system to your principles, the rules for models, prompts, retrieval and agents, and the federation, platform and mapping that carry it across an enterprise',
};

export const FRAMEWORK_REPO = 'https://github.com/sunilp/ai-governance-framework';
export const FRAMEWORK_TAG = 'v2.5.0';
export const kitUrl = (path: string) => `${FRAMEWORK_REPO}/blob/${FRAMEWORK_TAG}/${path}`;

const KIT_WORDS: Record<string, string> = {
  ai: 'AI', genai: 'GenAI', llm: 'LLM', rag: 'RAG', grc: 'GRC', eu: 'EU', iso: 'ISO', nist: 'NIST', rmf: 'RMF', coe: 'CoE', raci: 'RACI',
};
/** A readable name for a framework file: 'templates/ai-policy.md' -> 'AI policy'. */
export function kitLabel(path: string): string {
  const parts = path.split('/');
  const file = parts[parts.length - 1].replace(/\.(md|ya?ml)$/, '');
  const parent = parts.length > 1 ? parts[parts.length - 2] : '';
  // Files whose own name says little take their folder's name.
  const stem =
    file === 'README' ? (parent ? `${parent} overview` : 'framework overview')
    : file === 'START-HERE' ? 'start here'
    : file === 'governance' || file === 'governance-case-file' ? `${parent} ${file.replace('governance-', '').replace('governance', 'gate input')}`
    : /^stage-\d+-/.test(file) ? `${file.replace(/^stage-\d+-/, '')} controls`
    : file;
  const words = stem.toLowerCase().split(/[-\s]+/).filter(Boolean).map((w) => KIT_WORDS[w] ?? w);
  const text = words.join(' ').replace(/\biso (\d+)/i, 'ISO/IEC $1').replace('AI act', 'AI Act');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const AAFSE = { title: 'Agentic AI for Serious Engineers', url: 'https://www.amazon.com/dp/B0GVG6848F' };
const EVERY_STEP_BEFORE_22 = Array.from({ length: 21 }, (_, i) => i + 1);

export const STEPS: Step[] = [
  {
    n: 1, slug: '01-agree-what-governance-is-for', part: 'I',
    title: 'Agree what governance is for', short: 'Purpose',
    checklist: { item: 'PURPOSE', response: 'AGREED' },
    doneWhen: 'Your sponsor can explain, in a minute, why it makes delivery faster.',
    keptWhen: 'People who were not in the room can say who decides and what evidence they need.',
    session: {
      lead: 'Whoever is standing governance up',
      with: 'Your sponsor',
      bring: 'The name of whoever could stop a model from shipping today',
      leave: 'One agreed paragraph on decisions, owners, evidence, why governance speeds delivery and what harm would make you pause',
    },
    restsOn: [], patterns: [],
    deepDive: ['decisions, owners, evidence', 'what governance is not'],
    call: 'Governance exists to make safe delivery faster.',
    kit: ['README.md', 'START-HERE.md'], related: [],
  },
  {
    n: 2, slug: '02-mandate-and-one-page-policy', part: 'I',
    title: 'Get a mandate and a one-page AI policy', short: 'Mandate and policy',
    checklist: { item: 'MANDATE, POLICY', response: 'OWNED · PUBLISHED' },
    doneWhen: 'An executive owns AI risk, and the policy is published.',
    keptWhen: 'Three engineers picked at random can quote a rule and name its owner.',
    session: {
      lead: 'You, drafting for the executive who will own AI risk',
      with: 'The CRO, the AI Risk Committee and the Board Risk Committee',
      withSmall: 'The CTO, or a founder',
      bring: "Step 1's paragraph, and any policy you have or were about to copy",
      leave: 'A named executive owner, a written risk appetite and a published one-page policy',
    },
    restsOn: [1], patterns: [],
    deepDive: ['risk appetite', 'acceptable use', 'principles you can test'],
    call: 'One page, one executive owner. A policy nobody can test is a wish.',
    kit: ['templates/ai-policy.md', 'framework/operating-model/acceptable-use.md', 'templates/ai-risk-committee-charter.md'],
    related: [],
  },
  {
    n: 3, slug: '03-list-every-ai-system', part: 'I',
    title: 'List every AI system', short: 'Register',
    checklist: { item: 'REGISTER', response: 'COMPLETE' },
    doneWhen: 'Nothing reaches production without a register entry.',
    doneWhenSmall: 'Every system is listed in one file in a repo, and no model credential is issued without an entry.',
    keptWhen: 'The quarterly check against what is running finds nothing without an entry.',
    keptWhenSmall: 'The monthly sweep of cloud accounts and SaaS settings finds nothing without an entry.',
    session: {
      lead: 'AI Risk, which owns the register',
      leadSmall: 'The team lead, who owns the file',
      with: 'Procurement, finance, security and whoever runs your cloud accounts and SaaS tools',
      bring: 'The one-page policy, and access to contracts, bills, repositories and admin consoles',
      leave: 'One entry per AI system, and a gate that issues no production credential without one',
    },
    restsOn: [2], patterns: ['tool-agent-registry'],
    deepDive: ['shadow and vendor AI', 'agents as entries', 'model lineage'],
    call: 'The register is the gate: no entry, no production credential.',
    kit: ['templates/ai-inventory-entry.yaml', 'framework/governance-operations/ai-inventory.md'],
    related: [],
  },
  {
    n: 4, slug: '04-tier-every-system', part: 'I',
    title: 'Tier every system, and say no to some', short: 'Tier',
    checklist: { item: 'TIER', response: 'SET · SOME SAID NO' },
    doneWhen: 'Each entry has a tier, and the tier changes what it must pass.',
    doneWhenSmall: 'Each entry has a tier, and the tier decides who signs it off and what it must pass.',
    keptWhen: 'Every tier is checked again at each formal review and on each material change.',
    session: {
      lead: 'The product owner, who prepares each assessment',
      leadSmall: 'The team lead, who scores each system',
      with: 'The approver for each tier, and an independent validator for T1 and T2',
      bring: 'The register, your prohibited list from Step 2 and the risk matrices',
      leave: 'A tier on every entry, with its scores, overrides and approver recorded',
    },
    restsOn: [3], patterns: ['earn-the-complexity', 'workflow-first'],
    deepDive: ['overrides', 'agentic risk', 're-tiering', 'six worked examples'],
    call: 'Govern by tier, not by project. Decide the prohibited list before the first request.',
    kit: [
      'framework/risk-classification/risk-matrix.md',
      'framework/risk-classification/genai-risk-matrix.md',
      'framework/governance-operations/when-to-say-no.md',
      'templates/genai-use-case-assessment.md',
    ],
    related: [],
  },
  {
    n: 5, slug: '05-where-engineers-route-around-you', part: 'II',
    title: 'Find where your engineers will route around you', short: 'Known shortcuts',
    checklist: { item: 'SHORTCUTS', response: 'NAMED' },
    doneWhen: 'You can name the three shortcuts your teams take most.',
    keptWhen: 'Each quarter, a fresh read of the traces confirms your three shortcuts or replaces one.',
    keptWhenSmall: 'Each retrospective asks what the team skipped and why, and the list of three is updated.',
    session: {
      lead: 'AI Risk, which holds the register and the exception register',
      leadSmall: 'Someone outside the build team',
      with: 'Engineers and team leads in each business unit, the unit stewards and Security',
      withSmall: 'The whole build team',
      bring: 'The register, the exception register, shadow AI reports, gate results and cloud bills',
      leave: 'Three named shortcuts, each with its cause, who pays, and the kind of safety it needs',
    },
    restsOn: [1], patterns: [],
    deepDive: ['present bias', 'the demo that became production', 'normalised deviance'],
    call: 'A shortcut tells you something about your process.',
    kit: [
      'framework/operating-model/acceptable-use.md',
      'framework/operating-model/governance-metrics.md',
      'START-HERE.md',
    ],
    related: [],
  },
  {
    n: 6, slug: '06-make-the-governed-path-fastest', part: 'II',
    title: 'Make the governed path the fastest path', short: 'Paved road',
    checklist: { item: 'PAVED ROAD', response: 'FASTEST' },
    doneWhen: 'The paved road is quicker than the workaround.',
    keptWhen: 'The race is run again for each new shortcut, and the road still wins.',
    session: {
      lead: 'The platform team, which builds and runs the road',
      leadSmall: 'The team lead, who owns the repository template',
      with: 'AI Risk to approve each pattern, and a team that took the shortcut',
      withSmall: 'Whoever holds the vendor accounts and the CI settings',
      bring: "Step 5's top shortcut, one real system's steps and waits, and the framework's governance gate",
      leave: 'An approved endpoint, a repository template with the gate in its pipeline, and a race the road wins',
    },
    restsOn: [3, 5], patterns: ['harness-engineering', 'shadow-before-enforce'],
    deepDive: ['forcing functions', 'guardrails not gates', 'risk budgets'],
    call: 'Make the safe way the easy way, and enforce it in the pipeline, not in a meeting.',
    kit: ['reference-implementations/README.md', 'examples/customer-service-chatbot/governance.yaml'],
    related: [],
  },
  {
    n: 7, slug: '07-a-culture-that-reports-problems', part: 'II',
    title: 'Build a culture that reports problems', short: 'Reporting culture',
    checklist: { item: 'NEAR-MISSES', response: 'REPORTED · THANKED' },
    doneWhen: 'Someone reported a near-miss and was thanked for it.',
    keptWhen: 'Reports keep coming from more than one team, and none has led to blame.',
    keptWhenSmall: 'Reports keep coming from more than one person, and none has led to blame.',
    session: {
      lead: 'The Head of AI Operations, who owns the reporting line in the policy',
      leadSmall: 'The team lead, who reads the report channel',
      with: 'System owners, HR and a champion from each team that builds or runs AI',
      withSmall: 'The whole team',
      bring: "What happened to the last person who reported a problem, and Step 5's three shortcuts",
      leave: 'One report route, who replies and how fast, and who draws the line between honest mistake and reckless act',
    },
    restsOn: [5], patterns: [],
    deepDive: ['just culture', 'blameless review', 'the brilliant rule-breaker'],
    call: 'Thank people for near-misses. A culture that hides problems defeats every control.',
    kit: ['framework/operating-model/incident-forensics.md', 'templates/incident-report-genai.md'],
    related: [],
  },
  {
    n: 8, slug: '08-owners-and-decision-rights', part: 'III',
    title: 'Name owners and decision rights', short: 'Owners',
    checklist: { item: 'OWNERS', response: 'ONE PER DECISION' },
    doneWhen: 'Every decision has one accountable person.',
    doneWhenSmall: 'Every decision has one accountable person, and validation for any T1 or T2 system is booked outside the team.',
    keptWhen: 'At each formal review, every name in the entry still holds its role, and no T1 or T2 validator helped build what they validated.',
    keptWhenSmall: 'Whenever someone joins, leaves or changes role, the names and deputies in each entry are updated before the next decision.',
    session: {
      lead: 'AI Risk, which owns the register where the names live',
      leadSmall: 'The team lead',
      with: 'The approver for each tier, MRM, AI Operations and the business owner of your most important system',
      withSmall: 'Whoever answers for the company, and whoever will validate your T1 or T2 systems',
      bring: "The register, Step 4's tiers and the framework's approvals by tier",
      leave: 'One accountable name and a deputy for every decision, by tier, an escalation route, and validation booked outside the team at T1 and T2',
    },
    restsOn: [2, 4], patterns: ['decision-record', 'escalation-path'],
    deepDive: ['three lines', 'separation of duties', 'approvals by tier'],
    call: 'Builders never validate their own high-risk systems.',
    kit: [
      'framework/operating-model/roles-responsibilities.md',
      'framework/operating-model/roles-genai.md',
      'framework/operating-model/escalation-paths.md',
      'templates/ai-risk-committee-charter.md',
    ],
    related: ['005-ownership-and-decision-rights'],
  },
  {
    n: 9, slug: '09-gates-between-idea-and-production', part: 'III',
    title: 'Put gates between idea and production', short: 'Gates',
    checklist: { item: 'GATES', response: 'ENFORCED BY TIER' },
    doneWhen: "A system can't deploy without its tier's evidence pack.",
    doneWhenSmall: 'Your CI refuses a release with a row of its pack missing, and only the deploy job holds the production key.',
    keptWhen: 'Every release still reaches production only through the gate, and a pack with a row removed still fails it.',
    keptWhenSmall: 'Only the CI deploy job holds the production key, and a release with a row removed still fails.',
    session: {
      lead: 'AI Risk, which owns the evidence pack for each tier',
      leadSmall: 'The team lead, who signs the deployment',
      with: 'The platform team that runs the pipeline, and the deployment signers for each tier',
      withSmall: 'Whoever holds the CI settings, and the business owner who co-signs at T3',
      bring: "The framework's minimum evidence pack, your last release's deploy log, and the list of people who can deploy to production",
      leave: 'A gate that refuses a release with a row missing, one approval step per signer, and a pilot approval with users, data, end date and exit criteria',
    },
    restsOn: [4, 6, 8], patterns: ['approval-gate', 'capability-gate'],
    deepDive: ['the ten stages', 'fast lane', 'retroactive governance'],
    call: "A gate that can't stop a release isn't a gate.",
    kit: [
      'framework/governance-operations/governance-workflow.md',
      'framework/llm-lifecycle/deployment-gates.md',
      'framework/governance-operations/control-register.md',
    ],
    related: ['006-the-guardrail-lifecycle'],
  },
  {
    n: 10, slug: '10-evidence-that-blocks-releases', part: 'III',
    title: 'Make evidence block releases', short: 'Evidence that blocks',
    checklist: { item: 'EVIDENCE', response: 'BLOCKS RELEASES' },
    doneWhen: 'A failing evaluation has stopped a release.',
    keptWhen: 'The gate still stops a planted failure after every change to the pipeline or the framework pin, and each release is judged on cases the team has not tuned on.',
    keptWhenSmall: 'CI runs a known-bad report through the gate on every change to the workflow file, and the gate still fails it.',
    session: {
      lead: 'The AI lead, who owns the evaluation suites and the report',
      leadSmall: 'The engineer who owns the evaluation job in CI',
      with: "Model Risk Management, Security's red team and the platform team that runs the pipeline gate",
      withSmall: 'Whoever red-teams for you from outside the team, and whoever holds the CI settings',
      bring: "Your highest-tier system's last evaluation report, its tier's thresholds and suite sizes, and the pipeline's gate configuration",
      leave: 'Written claims with their metrics and thresholds, suites sized to the tier, and a release the gate has been seen to stop',
    },
    restsOn: [9], patterns: ['baseline-and-floor', 'verifier-loop', 'rubber-stamp-verifier'],
    deepDive: ['suite sizes', 'confidence bounds', 'red-team independence'],
    call: 'A gate that has never said no has not been tested.',
    kit: [
      'framework/llm-lifecycle/evaluation-governance.md',
      'framework/ai-security/red-teaming-protocol.md',
      'templates/red-team-report.md',
    ],
    book: { ...AAFSE, note: 'Chapter 6 goes deeper on evaluation suites that can stop a release.' },
    related: ['003-measuring-detectors', '006-the-guardrail-lifecycle'],
  },
  {
    n: 11, slug: '11-run-watch-respond-review-retire', part: 'III',
    title: 'Run it: watch, respond, review, retire', short: 'Run and respond',
    checklist: { item: 'OPERATIONS', response: 'DRILLED' },
    doneWhen: 'An incident drill has run end to end.',
    keptWhen: 'Every quarterly kill switch test passes, and no exception in the register is past its expiry date.',
    keptWhenSmall: 'Each quarter someone tries the stop and it works, and no exception is past its expiry date.',
    session: {
      lead: 'AI Operations, which runs on-call and the incident playbooks',
      leadSmall: 'The team lead, who holds the keys',
      with: 'The system owner, the business owner, AI Risk, Compliance and whoever holds the stop',
      withSmall: 'The whole team, and whoever shares your on-call rota',
      bring: 'The kill switch runbook and its last test record, the exception register, and one fault from your near-miss log',
      leave: 'A drill run end to end, its timings recorded, and every gap it found with an owner and a date',
    },
    restsOn: [7, 9],
    patterns: ['escalation-path', 'fail-closed-degrade-on-exposure', 'the-expiring-exception', 'silent-fail-open'],
    deepDive: ['drift', 'kill switches', 'exceptions that expire', 'retirement'],
    call: 'Every exception expires. Every system has a way to stop.',
    kit: [
      'framework/llm-lifecycle/monitoring.md',
      'templates/incident-report-template.md',
      'templates/exception-register.md',
      'framework/operating-model/review-cadence.md',
    ],
    related: ['007-telemetry-audit-and-review', '008-production-execution'],
  },
  {
    n: 12, slug: '12-turn-principles-into-tests', part: 'IV',
    title: 'Turn principles into tests', short: 'Tests',
    checklist: { item: 'PRINCIPLES', response: 'TESTED' },
    doneWhen: 'Every principle in your policy has a test and an owner.',
    doneWhenSmall: 'Every principle in your policy file names a test and a person, or a checkable reason it does not apply.',
    keptWhen: 'Every principle still has a current passing result in the latest evidence pack, and each material change reopens the impact assessment.',
    keptWhenSmall: 'CI still runs every row it can, and each new system adds its own line to the principles table.',
    session: {
      lead: 'AI Risk, which owns the policy and the evidence pack for each tier',
      leadSmall: 'The CTO, who owns the policy file',
      with: 'The Responsible AI lead, Compliance, the DPO, Security, Model Risk Management, and the product owner of your highest-tier system',
      withSmall: 'The team lead, and whoever red-teams for you from outside the team',
      bring: "Your policy's principles, the framework's pre-deployment checklist, and your highest-tier system's impact assessment and evidence pack",
      leave: 'One row per principle, each with a commitment a test can fail, its threshold, one owner and a row in the pack, plus a log of stakeholder input and what it changed',
    },
    restsOn: [2, 10], patterns: ['baseline-and-floor', 'failure-buckets'],
    deepDive: ['impact assessment', 'stakeholder input'],
    call: 'A principle without a test is a slogan.',
    kit: ['framework/compliance/responsible-ai-checklist.md', 'templates/impact-assessment-template.md'],
    related: [],
  },
  {
    n: 13, slug: '13-choose-your-fairness-trade-off', part: 'IV',
    title: 'Choose your fairness trade-off on purpose', short: 'Fairness',
    checklist: { item: 'FAIRNESS', response: 'CHOSEN · SIGNED' },
    doneWhen: 'The fairness metric was chosen, written down and signed.',
    keptWhen: 'Every model change and formal bias evaluation reruns the chosen metric on fresh cases, and any change to the metric or threshold is signed again before results are seen.',
    keptWhenSmall: 'Whenever the model or the people it decides about change, the business owner rereads the metric and its cost, and the team lead signs again.',
    session: {
      lead: 'The business owner, who accepts the residual risk the choice creates',
      leadSmall: 'The business owner who co-signs the deployment',
      with: 'The Responsible AI lead, Compliance and Legal, the AI lead with per-group counts, and Model Risk Management, who signs',
      withSmall: 'The team lead, who signs, and any validator outside the team',
      bring: 'The decision and who bears each error, the protected attributes and proxies, and per-group counts from one test set',
      leave: 'One gating metric per attribute with its threshold, reason and cost in numbers, written before the run and signed',
    },
    restsOn: [12], patterns: [],
    deepDive: ['why the metrics conflict', 'LLM bias testing'],
    call: 'You cannot satisfy every fairness metric at once, so choose one in the open.',
    kit: ['framework/responsible-ai/bias-detection-llm.md'], related: [],
  },
  {
    n: 14, slug: '14-explain-disclose-allow-appeal', part: 'IV',
    title: 'Explain, disclose and allow appeal', short: 'Explain and appeal',
    checklist: { item: 'EXPLANATION, APPEAL', response: 'AVAILABLE' },
    doneWhen: 'An affected person can find out, and contest the outcome.',
    keptWhen: 'At each formal review the request log shows every contest answered by someone who could change the outcome, and a planted contest still reaches the decider after any change to the channel or the label.',
    keptWhenSmall: 'Each quarter someone outside the team contests a planted wrong answer, and it reaches the team lead with a reference and a recorded outcome.',
    session: {
      lead: 'The system owner, who owns the request log',
      leadSmall: 'The team lead, who decides contests',
      with: 'The business owner, the product owner who owns the label text, Compliance, and whoever runs complaints',
      withSmall: 'Whoever reads the shared inbox, and someone who can review work they did not do',
      bring: 'One wrong output from your near-miss log, the label text for each channel, one request rebuilt from the audit trail, and your complaints process',
      leave: 'A label and mark per channel, an explanation built from the record, a route that ends with a person who can change the outcome, a request log, and one planted contest followed to a recorded outcome',
    },
    restsOn: [12], patterns: [],
    deepDive: ['explanations by audience', 'disclosure and marking', 'recourse'],
    call: 'If a person cannot contest it, you have not explained it.',
    kit: ['framework/responsible-ai/transparency-standards.md', 'templates/model-card-template.yaml'],
    related: [],
  },
  {
    n: 15, slug: '15-make-human-oversight-real', part: 'IV',
    title: 'Make human oversight real', short: 'Oversight',
    checklist: { item: 'OVERSIGHT', response: 'CAN OVERRULE' },
    doneWhen: 'Reviewers can, and sometimes do, overrule the system.',
    keptWhen: 'A planted round runs through the real review queue each quarter and after every material change, and every miss leads to a change in process or training.',
    keptWhenSmall: 'Once a quarter someone slips a known-bad output into the real flow, and the team treats any miss as a finding about the check.',
    session: {
      lead: 'The product owner, who owns human oversight for the system',
      leadSmall: 'The team lead',
      with: 'Two or three of the reviewers, their manager, the AI lead, and AI Operations, which tracks the override rate',
      withSmall: 'Everyone who reviews AI output on the team',
      bring: "Your highest-tier system's oversight document, a screenshot of its review screen, last quarter's override rate and the near-miss log",
      leave: "One written question per review, the evidence on the reviewer's screen, a cap per shift, a reject that needs no reason, and a planted round with its bar set",
    },
    restsOn: [8, 12], patterns: ['approval-gate', 'escalation-path', 'rubber-stamp-verifier'],
    deepDive: ['automation bias', 'in, on and over the loop'],
    call: 'A reviewer you have never seen catch an error is a rubber stamp, not oversight.',
    kit: ['framework/responsible-ai/human-in-loop-patterns.md'],
    book: { ...AAFSE, note: 'Chapter 5 covers human-in-the-loop design for agent systems in depth.' },
    related: ['004-the-decision-layer'],
  },
  {
    n: 16, slug: '16-bound-reliability-safety-privacy', part: 'IV',
    title: 'Bound reliability, safety and privacy', short: 'Safety and privacy',
    checklist: { item: 'LIMITS', response: 'TESTED PER TIER' },
    doneWhen: 'Hallucination, abuse and leak limits are tested per tier.',
    doneWhenSmall: 'Your wrong-output, abuse and leak limits are committed before the evaluation job, and each has judged a run.',
    keptWhen: 'Every release is judged against limits signed before its run, the leak test reruns on any change to sources, index or retrieval, and no limit moves except by an exception with an expiry.',
    keptWhenSmall: 'The limits file predates every run it judges, and CI still runs the leak test.',
    session: {
      lead: 'The product owner, who writes the limits into the risk assessment',
      leadSmall: 'The team lead, who signs the limits',
      with: "The AI lead, Security's red team, the DPO, Model Risk Management and the tier's approver",
      withSmall: 'Whoever red-teams for you from outside the team, and whoever answers for personal data',
      bring: "The risk assessment, your tier's thresholds, the last evaluation and red-team reports, and where personal data goes",
      leave: 'A signed, dated limit for wrong output, abuse and leaks, a canary test in the pipeline, and a data map with one row per copy',
    },
    restsOn: [10, 12], patterns: ['tiered-detection', 'verdict-composition', 'the-uncalibrated-ensemble'],
    deepDive: ['hallucination policy', 'data minimisation', 'provenance'],
    call: 'Set the limit before you measure, not after.',
    kit: ['framework/responsible-ai/hallucination-policy.md', 'framework/ai-security/adversarial-robustness.md'],
    related: ['002-detector-architecture'],
  },
  {
    n: 17, slug: '17-govern-models-vendors-prompts-retrieval', part: 'V',
    title: 'Govern models, vendors, prompts and retrieval', short: 'Models, prompts, RAG',
    checklist: { item: 'MODELS, PROMPTS', response: 'VERSIONED · REVIEWED' },
    doneWhen: 'Prompts and model versions are reviewed and versioned like code.',
    doneWhenSmall: 'Every prompt change goes through a pull request that runs the suite and gets the review its tier requires.',
    keptWhen: 'Every release record still names the model, prompt, index and guardrail versions with the evaluation that passed them, and no prompt, model or governed source has changed since its last suite run.',
    keptWhenSmall: 'CI still runs the suite on every change to the prompts folder, each change still gets its tier\'s review, and the vendor canary still runs each month.',
    session: {
      lead: 'The AI lead, who owns prompt review and revalidation',
      leadSmall: 'The engineer who owns the prompts and the evaluation job',
      with: 'The prompt engineering lead, Security, AI Risk, AI Operations, Legal and the owner of each retrieval source',
      withSmall: 'Whoever holds your vendor accounts, and a peer who did not write the prompt for any T3 change or major version',
      bring: "The current release's model, prompt, index and guardrail versions, the last three prompt changes with their reviews, the list of retrieval sources and the vendor contract",
      leave: 'A release record tied to its evidence, a route for each kind of change with the reviewer deciding major or minor, an owner for every source, and the vendor questions with the answers that would stop you',
    },
    restsOn: [9, 10], patterns: ['earn-the-complexity', 'workflow-in-an-agent-costume', 'hallucinated-done'],
    deepDive: ['vendor exit plans', 'RAG permissions', 'fine-tuning', 'deprecation'],
    call: 'A prompt change is a code change.',
    kit: [
      'framework/llm-lifecycle/model-selection.md',
      'framework/llm-lifecycle/prompt-engineering-standards.md',
      'framework/llm-lifecycle/rag-governance.md',
      'framework/compliance/third-party-model-risk.md',
    ],
    related: [],
  },
  {
    n: 18, slug: '18-agents-identity-and-bounded-authority', part: 'V',
    title: 'Give agents identity and bounded authority', short: 'Agent identity, authority',
    checklist: { item: 'AGENT AUTHORITY', response: 'GRANTED · BOUNDED' },
    doneWhen: "No agent can call a tool it wasn't granted.",
    doneWhenSmall: 'Every agent runs on its own identity, and an ungranted call through your tool proxy is refused and logged.',
    keptWhen: "Each agent's allowlist still matches the tools it called in a sampled week, and an ungranted call is still refused after every change to its tools, identity or gateway.",
    keptWhenSmall: "CI sends one ungranted call with each agent's identity on every merge, and it is still refused.",
    session: {
      lead: "The technical owner, who owns each agent's identity record and grants",
      leadSmall: 'The engineer who owns the tool proxy',
      with: "Security, the identity platform team, each tool's owner and AI Operations, which holds the stop",
      withSmall: 'Whoever runs your cloud identity settings, and Security',
      bring: "Each agentic system's register entry, the credentials its agents use today, and a sampled week of agent action records",
      leave: 'An identity record and owner for every agent, grants with scopes, caps and end dates, and one ungranted call seen refused at the tool',
    },
    restsOn: [3, 9, 15],
    patterns: ['attenuating-delegation', 'bounded-grant', 'authority-at-the-call-site', 'chokepoint-placement'],
    deepDive: ['delegation chains', 'tool authority', 'multi-agent risk'],
    call: 'Agents get identity and least authority before they get tools.',
    kit: [
      'framework/llm-lifecycle/agent-identity-and-tool-governance.md',
      'framework/llm-lifecycle/multi-agent-governance.md',
      'framework/risk-classification/agentic-ai-risk.md',
    ],
    book: { ...AAFSE, note: 'Chapter 10 covers agent authority and audit trails in depth.' },
    related: ['001-the-control-plane', '004-the-decision-layer'],
  },
  {
    n: 19, slug: '19-federate-standards-and-delivery', part: 'VI',
    title: 'Federate: central standards, local delivery', short: 'Same stack, every business unit',
    checklist: { item: 'BUSINESS UNITS', response: 'SELF-SERVE' },
    doneWhen: 'Business units run governance without queuing on the centre.',
    doneWhenSmall: 'A new engineer can ship a T3 or T4 system from the rules written in the repository, without asking the person who wrote them.',
    keptWhen: 'Each quarter, every request a unit sends the centre is a decision the centre keeps, and no register entry relies on shared evidence for a version it no longer runs.',
    keptWhenSmall: 'Someone new still ships a T3 release from the written rules alone, and the rules change only through the repository.',
    session: {
      lead: 'The CoE lead, who owns the standards and the road',
      leadSmall: 'The team lead',
      with: 'AI Risk, the platform team, Model Risk Management, and the product owner and business owner from each unit that builds AI',
      withSmall: 'Whoever joined the team most recently',
      bring: "One unit's last release with every request it sent to the centre, the register's portfolio view, and the framework's governance metrics",
      leave: 'A written split of what the centre owns and decides and what each unit runs, rules for reusing evidence, and every request that should not have reached the centre, with an owner',
    },
    restsOn: [6, 8], patterns: [],
    deepDive: ['hub and spoke', 'portfolio view', 'metrics', 'the board'],
    call: 'The centre sets standards and builds the road. Teams deliver.',
    kit: [
      'framework/operating-model/ai-coe-design.md',
      'framework/operating-model/governance-metrics.md',
      'framework/operating-model/board-reporting.md',
      'framework/operating-model/ai-literacy.md',
    ],
    related: [],
  },
  {
    n: 20, slug: '20-build-governance-into-the-platform', part: 'VI',
    title: 'Build governance into the platform', short: 'Platform',
    checklist: { item: 'CONTROLS', response: 'IN THE PLATFORM' },
    doneWhen: 'Most controls from development to deployment are partly or fully automated, and every manual one has an owner.',
    doneWhenSmall: 'One repository template, one CI job and one credential path carry every release and every model call on your accounts.',
    keptWhen: 'Each shared piece, broken in a drill, still fails the way its signed design says, and no team keeps a private copy of a control the platform runs.',
    keptWhenSmall: 'Whenever the workflow file or the pin changes, CI still refuses a release without the gate, and no model call on your accounts bypasses the wrapper.',
    session: {
      lead: 'The platform team, which runs the five shared pieces',
      leadSmall: 'The team lead, who owns the template and the vendor key',
      with: 'AI Risk, AI Operations and the architecture review board',
      withSmall: 'Whoever holds the CI settings, and the team you share on-call with',
      bring: "The framework's control files with their automation marks, your last T1 release's hand checks, and what each shared service does when down",
      leave: 'Each repeating control placed in a shared piece, a signed failure mode per piece, and a drill that broke one and watched the fallback start',
    },
    restsOn: [6, 9, 10], patterns: ['chokepoint-placement', 'split-the-log', 'decision-record'],
    deepDive: ['gateway', 'registry', 'policy as code', 'shared evals', 'architecture direction'],
    call: 'Automate the controls that repeat. Keep committees for high-risk approvals and exceptions.',
    kit: [
      'reference-implementations/README.md',
      'controls/stage-07-deployment.yaml',
      'framework/operating-model/grc-integration.md',
    ],
    book: { title: 'Designing Agentic Systems', note: 'Covers the platform architecture behind a paved road for agents.' },
    related: ['008-production-execution', '001-the-control-plane'],
  },
  {
    n: 21, slug: '21-reuse-controls-and-evidence', part: 'VI',
    title: 'Reuse one set of controls and evidence across regulators', short: 'One evidence pack, reused across regulators',
    checklist: { item: 'REGULATORS', response: 'ONE EVIDENCE PACK' },
    doneWhen: 'One evidence pack supports every obligation that applies to you, with the gaps written down.',
    doneWhenSmall: 'One file in the repository maps every rule you answer to a control and a linked record, with the gaps written down.',
    keptWhen: 'Every regulatory change and every material change is checked against the mapping by system ID, and every open gap still has an owner and a date to look again.',
    keptWhenSmall: 'A new market, contract or tool adds its rows to the obligation file before it goes live, and every open gap still has an owner.',
    session: {
      lead: 'Compliance, which owns the applicability record and the regulatory change log',
      leadSmall: 'The team lead, with counsel booked for the applicability call',
      with: 'Counsel, AI Risk, the DPO, the system owner and whoever answers audit and customer questionnaires',
      withSmall: 'Counsel, and whoever answers customer questionnaires',
      bring: "The register, the framework's four compliance mappings, every audit request and questionnaire from this year, and your highest-tier system's evidence pack",
      leave: 'An applicability record for each system, each obligation mapped to a control ID and a linked record, and a gap list with owners',
    },
    restsOn: [3, 10, 11], patterns: ['decision-record', 'split-the-log'],
    deepDive: ['EU AI Act', 'ISO/IEC 42001', 'NIST AI RMF', 'SR 26-2', 'change monitoring'],
    call: 'Keep one mapping from rules to controls and reuse it. Never build a programme per regulator.',
    kit: [
      'framework/compliance/eu-ai-act-mapping.md',
      'framework/compliance/iso-42001-mapping.md',
      'framework/compliance/nist-ai-rmf-mapping.md',
      'framework/compliance/multi-jurisdictional-guide.md',
      'framework/compliance/regulatory-change-monitoring.md',
    ],
    related: ['007-telemetry-audit-and-review'],
  },
  {
    n: 22, slug: '22-walk-one-system-through-it-all', part: 'Close',
    title: 'Walk one system through it all', short: 'Walk-through',
    checklist: { item: 'ONE SYSTEM', response: 'TRACED END TO END' },
    doneWhen: 'You can trace one high-risk system through every step and show the evidence at each.',
    doneWhenSmall: "Someone from another team can open a record for every step that applies to your riskiest system, and a one-line reason for every step that doesn't.",
    keptWhen: "Each year a T1 system picked at random is walked again by someone who didn't build it, and every gap from the last walk is closed or still has an owner and a date.",
    keptWhenSmall: 'At each yearly review someone from another team walks your riskiest system again, and every gap from the last walk is closed or still owned.',
    session: {
      lead: 'Model Risk Management and Compliance, which run the yearly mock examination of every T1 system',
      leadSmall: "Someone from another team who didn't build the system",
      with: 'The system owner, who opens each record, and the owner of every record the walk asks for',
      withSmall: 'The team lead, who opens each record',
      bring: "Your highest-risk system's register entry, the 22 steps, and every control the register applies to its tier and type",
      leave: 'A link to the record each step left, every gap marked never done or never recorded with an owner and a date, and the permission checked against the last approval',
    },
    restsOn: EVERY_STEP_BEFORE_22, patterns: [],
    deepDive: ["the framework's T1 governance case file, start to finish"],
    call: 'Governance is proven on one real system, not on a slide.',
    kit: ['examples/customer-service-chatbot/governance-case-file.md'], related: [],
  },
];

export const stepByN = (n: number): Step | undefined => STEPS.find((s) => s.n === n);
export const stepBySlug = (slug: string): Step | undefined => STEPS.find((s) => s.slug === slug);
export const stepsInPart = (part: Part): Step[] => STEPS.filter((s) => s.part === part);
export const stepHref = (s: Step): string => `/governance/${s.slug}/`;

/** Steps that rest on n. Step 22 rests on everything by definition, so it is left out. */
export const holdsUp = (n: number): number[] =>
  STEPS.filter((s) => s.n !== 22 && s.restsOn.includes(n)).map((s) => s.n);

/** Link for a step number, or null while its essay is unwritten. */
export const writtenHref = (written: ReadonlySet<string>) => (n: number): string | null => {
  const s = stepByN(n);
  return s && written.has(s.slug) ? stepHref(s) : null;
};

export function neighbours(n: number): { prev?: Step; next?: Step } {
  return { prev: stepByN(n - 1), next: stepByN(n + 1) };
}
