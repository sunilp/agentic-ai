"""Score every saved answer again and compare with the score in the record.

    python3 docs/proof/runs/check_scores.py

It calls no model and needs nothing but Python. The rules are those of
dia-scoring-v2.2:

- correctness is the share of the expected answer's key words that the answer has
- grounded is 1 if the answer cites the file that holds the answer, 0.5 if it
  cites only other files, and 0 if it cites none. File names are compared, not
  folders.
- the score is correctness times 0.6 plus grounded times 0.4, and 0.7 passes
- citing a file the agent never retrieved fails the answer
- a question the documents cannot answer passes if the agent flags it for a
  person or says it cannot answer, whatever else it says

It matches words, so a pass does not mean the answer is right. All 17 answers to
question tc09 pass, and none of them gives the 0.6 it asks for.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
QUESTIONS = HERE.parents[2] / "project" / "doc-intelligence-agent" / "evals" / "dataset.jsonl"
# Every setup in each run, and how many times it was run.
RUNS = {
    "ref-sonnet55-2026-11-v22": (
        ("workflow", "agent", "multi", "workflow_h", "agent_h", "workflow_h_ungated", "agent_h_ungated"), 1),
    "var-sonnet55-2026-11-v22": (("workflow", "agent"), 5),
}
WEIGHTS = {"correctness": 0.6, "grounded": 0.4}
PASS = 0.7

WORD = re.compile(r"[a-z0-9_]+(?:\.[0-9]+)?")
SKIP = set(
    "a an and are as at be by can do does for from has have how if in into is it its "
    "of on or so than that the their them then there these this to was were what when "
    "where which while who why will with without".split()
)
CANNOT = (
    "do not contain", "does not contain", "not contain", "does not mention",
    "do not mention", "no information", "not enough information", "insufficient",
    "cannot answer", "can't answer", "unable to answer", "couldn't find",
    "could not find", "can't find", "unable to find", "not covered", "no relevant",
    "not provided in", "outside the scope",
)
CITATION = re.compile(r"\[sources?:\s*([^\]]+)\]", re.IGNORECASE)
FILE = re.compile(r"[\w./-]+\.[A-Za-z]\w*")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")


def words(text: str) -> list[str]:
    return WORD.findall(text.lower())


def has_digit(word: str) -> bool:
    return any(c.isdigit() for c in word)


def correctness(expected: str, answer: str) -> float:
    """The share of the expected key words in the answer. Numbers must match exactly."""
    keys = {w for w in words(expected) if has_digit(w) or (len(w) >= 3 and w not in SKIP)}
    if not keys:
        return 0.0
    said = words(answer)
    found = 0
    for key in keys:
        if has_digit(key):
            found += key in said
        else:
            found += any(w.startswith(key[: max(4, len(key) - 3)]) for w in said)
    return round(found / len(keys), 4)


def code_ranges(text: str) -> list[tuple[int, int]]:
    """Where the answer is code: a citation marker that starts there is only an example."""
    ranges, prose = [], []
    fence, fence_at, prose_at, at = "", 0, 0, 0
    for line in text.splitlines(keepends=True):
        body = line.rstrip("\r\n")
        if not fence:
            opened = FENCE.match(body)
            if opened:
                fence, fence_at = opened.group(1), at
                prose.append((prose_at, at))
        elif body.strip() and set(body.strip()) == {fence[0]} and len(body.strip()) >= len(fence):
            ranges.append((fence_at, at + len(line)))
            fence, prose_at = "", at + len(line)
        at += len(line)
    if fence:
        ranges.append((fence_at, len(text)))
    else:
        prose.append((prose_at, len(text)))

    for start, end in prose:
        # Inline code never crosses a blank line.
        cuts = [start]
        for gap in re.compile(r"\n[ \t]*\n").finditer(text, start, end):
            cuts += [gap.start(), gap.end()]
        cuts.append(end)
        for left, right in zip(cuts[::2], cuts[1::2]):
            ticks = list(re.compile(r"`+").finditer(text, left, right))
            i = 0
            while i < len(ticks):
                same = [j for j in range(i + 1, len(ticks)) if len(ticks[j][0]) == len(ticks[i][0])]
                if same:
                    ranges.append((ticks[i].start(), ticks[same[0]].end()))
                    i = same[0]
                i += 1
    return sorted(ranges)


def cited(answer: str) -> set[str]:
    """The file names in the answer's [Source: ...] markers, outside code."""
    ranges, names, at = code_ranges(answer), set(), 0
    while marker := CITATION.search(answer, at):
        inside = [end for start, end in ranges if start <= marker.start() < end]
        if inside:
            at = inside[0]
            continue
        text = re.sub(r"\([^)]*\)", " ", marker[1])
        names |= {name.rsplit("/", 1)[-1] for name in FILE.findall(text)}
        at = marker.end()
    return names


def score(question: dict, record: dict) -> dict:
    answer = record["answer"]
    if question["category"] == "no_answer" or question["expected_answer"].strip().lower() == "escalate":
        ok = record["escalated"] or any(phrase in answer.lower() for phrase in CANNOT)
        value = 1.0 if ok else 0.0
        return {"correctness": value, "grounded": value, "weighted": value, "passed": ok,
                "failures": [] if ok else ["escalation_missed"]}
    right = correctness(question["expected_answer"], answer)
    names = cited(answer)
    holds = {s.rsplit("/", 1)[-1] for s in question["expected_sources"]}
    seen = {c["source"].rsplit("/", 1)[-1] for c in record["citations"]}
    grounded = 0.0 if not names else 1.0 if names & holds else 0.5
    total = round(right * WEIGHTS["correctness"] + grounded * WEIGHTS["grounded"], 4)
    failures = [tag for tag, yes in (
        ("incorrect", right < 0.5),
        ("no_citation", not names),
        ("wrong_source", bool(names) and not names & holds),
        ("hallucinated", not names <= seen),
        ("false_escalation", record["escalated"]),
    ) if yes]
    return {
        "correctness": right,
        "grounded": grounded,
        "weighted": total,
        "passed": total >= PASS and names <= seen,
        "failures": failures,
    }


def lines(path: Path) -> list[dict]:
    # Split on the newline only: an answer may hold other line separators.
    return [json.loads(line) for line in path.read_text(encoding="utf-8").split("\n") if line]


def main() -> int:
    questions = {q["id"]: q for q in lines(QUESTIONS)}
    wrong = 0
    for run, (setups, times) in RUNS.items():
        print(run)
        files = {path.stem for path in (HERE / run).glob("*.jsonl")}
        if files != {*setups, "verifier_recall"} and files != {*setups}:
            wrong += 1
            print(f"  the files are {sorted(files)}")
        for setup in setups:
            records = lines(HERE / run / f"{setup}.jsonl")
            expected = sorted((q, n) for q in questions for n in range(times))
            if sorted((r["case_id"], r["repeat"]) for r in records) != expected:
                wrong += 1
                print(f"  {setup}: an answer is missing or there twice")
            if any(r["arm"] != setup for r in records):
                wrong += 1
                print(f"  {setup}: an answer from another setup")
            passed = 0
            for record in records:
                question = questions[record["case_id"]]
                if record["query"] != question["query"]:
                    raise SystemExit(f"{setup} {record['case_id']}: not the question in the test set")
                ours = score(question, record)
                passed += ours["passed"]
                saved = {k: record["score"][k] for k in ours}
                if saved != ours:
                    wrong += 1
                    print(f"  {setup} {record['case_id']} repeat {record['repeat']}: saved {saved}, now {ours}")
            print(f"  {setup}: {passed} of {len(records)} pass")
    print("Every answer is here, and every score matches." if not wrong else f"Problems found: {wrong}")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
