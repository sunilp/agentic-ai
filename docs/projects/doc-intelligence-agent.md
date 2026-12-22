# Document Intelligence Agent

A document question-answering system that retrieves evidence from ingested documents and answers with citations.

## What it does

- Ingests PDF, markdown, and text documents
- Chunks and indexes content using vector similarity
- Retrieves relevant passages for a query
- Answers with source citations
- Flags an answer for a person when the evidence is weak

## Architecture walkthrough

The system has four layers, each responsible for a distinct concern. The diagram below shows the full architecture; the narrative walks through each layer and the decisions behind it.

<figure>
  <img src="https://agenticlab.sunilprakash.com/assets/diagrams/system-architecture.svg" alt="Document Intelligence Agent system architecture showing ingestion pipeline, retrieval layer, agent loop, and response pipeline" />
  <figcaption>Figure 1: System architecture -- ingestion, retrieval, agent loop, and response pipeline</figcaption>
</figure>

**Ingestion pipeline.** Documents enter through the document loader (`src/ch02/tools/document_loader.py`), which handles PDF, markdown, and plain text. The loader returns the plain text. The chunker cuts it into pieces of about 1,000 characters that overlap by 200, and ends a piece at a paragraph break when there is one nearby. With no overlap, a sentence can be cut off from the one that explains it. With too much, you pay for the same text twice. After chunking, each chunk is embedded using a sentence-transformer model and stored in the vector index.

**Retrieval layer.** Given a query, the retriever embeds it using the same model and runs a cosine similarity search against the index. It returns the top-5 chunks ranked by relevance score. Chapter 6 suggests one addition, a neighbor boost: when a chunk scores well, the chunks on either side of it get a small lift too. That keeps related content together and helps when an answer is split across two chunks.

**Agent loop.** The orchestration layer comes in three configurations, each built in a different chapter:

1. **Workflow** (`src/ch03/workflow.py`): Fixed pipeline. Retrieve, build context, answer. One model call. Deterministic control flow.
2. **Single agent** (`src/ch03/agent.py`): A budget of 5 steps. It can call the tools you register, such as another search, and it flags weak answers for a person.
3. **Multi-agent** (`src/ch04_multiagent/`): A retriever finds the passages, a reasoner writes the answer from them, and a verifier checks the answer against its sources. If the verifier objects, the reasoner tries again with the objection in hand.

**Response pipeline.** The single agent gives its answer a confidence, based on how relevant the passages were and on whether the answer cites a source. Below 0.6 it returns the answer with a flag that says a person should look. A stricter version would check that every citation points at a document in the index, and ask again when one does not.

## Two implementations, one comparison

This project is built twice to demonstrate the core architectural tradeoff:

1. **Workflow** (`src/ch03/workflow.py`): Fixed pipeline. Retrieve, build context, answer. One model call. Deterministic.
2. **Agent** (`src/ch03/agent.py`): A budget of 5 steps. It can call the tools you register. One model call or several.

`ComparisonRunner` in `src/ch03/compare.py` runs both on the same questions and prints tokens, time, confidence and flags side by side. It gives the agent no tools, so register a search tool there if you want the agent to search again.

## Results

> **Correction, December 2026.** An earlier version of this page gave results for the agent. The numbers cannot be reproduced from the published test set and scoring code, so they have been taken down, along with the lessons drawn from them.

On 10 November 2026 we ran the agent seven ways on the same questions. The [results](../proof/runs/ref-sonnet55-2026-11-v22/RESULTS.md) and [every answer](../proof/runs/) are here.

## What we would change

**Replace the confidence rule with a calibrated one.** The agent mostly uses retrieval relevance as a stand-in for confidence in its answer, with one fixed threshold. That is a rough guess. Fitting it to scored answers from a real evaluation would make for better decisions about when to escalate.

**Add query expansion.** When the words in a question do not match the words in the documents, retrieval misses. Generating two or three versions of the question before searching helps, and it does not need an agent loop.

**Chunk by the structure of the document.** The chunker looks for paragraph breaks and nothing else. Technical documents have natural boundaries: headings, code blocks, numbered lists. A chunker that respects them would split fewer answers in two.

**Learn from corrections.** A person who corrects or rejects an answer is giving you exactly the signal you need. Log it, tie it back to the question, the passages and the answer, and use it to set the thresholds.

**Build the router from day one.** Send simple questions to the workflow, and pass the rest to the agent when the workflow's retrieval is weak. The routing rule is small. Starting with it is easier than adding it later.

## Chapter cross-references

| Chapter | What gets built |
|---------|-----------------|
| Chapter 2: Tools, Context, and the Agent Loop | Tool registry, document loader, chunker, retriever, basic agent loop |
| Chapter 3: Workflow-First, Agent-Second | Workflow implementation, bounded agent, side-by-side comparison |
| Chapter 4: Multi-Agent Without Theater | Multi-agent architecture with retriever, reasoner, and verifier |
| Chapter 6: Evaluating and Hardening Agent Systems | Eval harness, tracer, reliability hardening, cost profiler, security hardening |
| Chapter 7: When Not to Use Agents | Decision framework |

## Evidence

- [Failure Case Studies](https://agenticlab.sunilprakash.com/evidence/failure-cases/): five worked examples of how an agent like this fails, with a fix for each
- [Trace Examples](https://agenticlab.sunilprakash.com/evidence/trace-example/): three worked examples of a trace, and how to read one

## Running

```bash
make install
python -m src.ch02.run --docs path/to/your/documents/
make eval
```

Both commands use the first agent, from Chapter 2.

## Evaluation

The test set has 30 questions in 11 categories:

| Category | Questions |
|----------|-----------|
| Technical detail | 10 |
| Simple retrieval | 3 |
| Comparison | 3 |
| Design reasoning | 3 |
| Conceptual | 2 |
| Error handling | 2 |
| Security | 2 |
| No answer in the documents | 2 |
| Judgment | 1 |
| Failure handling | 1 |
| Enumeration | 1 |

See `evals/rubric.yaml` for the scoring criteria that `make eval` uses, and `evals/dataset.jsonl` for the questions. The November run used its own scoring, described on [its page](https://agenticlab.sunilprakash.com/evidence/document-agent-seven-ways/).

## Critical failure surfaces

These are not bugs to fix -- they are architectural constraints to understand and design around.

- **Retrieval miss**: The answer exists in the documents but the query does not match the right chunks. Query expansion and a neighbor boost help.
- **Context overflow**: Too many retrieved chunks degrade answer quality by diluting focus. Mitigated by chunk relevance thresholds.
- **Hallucination on sparse evidence**: The model generates plausible-sounding but unsupported answers when retrieval is weak. A minimum relevance score helps.
- **Escalation threshold tuning**: Too conservative means unhelpful escalations; too permissive means hallucinated answers. Requires calibration against evaluation data.
- **Chunk boundary splits**: Information spanning chunk boundaries may be retrieved but separated by unrelated content. A neighbor boost and more overlap help.
