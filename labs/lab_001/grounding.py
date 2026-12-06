"""Invention check: does an answer state specifics the agents' knowledge base never gave them?

The Lab-001 rubric scores "grounded" against the dataset's reference answers, which are
generic templates. The agents only ever had the canned knowledge base, the account
record and the ticket tool. This check scores each answer against exactly that text.

Definition (v2). v1 was fixed before looking at results; validating it on 25 hand-labelled
answers gave 17/25 agreement, with two systematic errors, fixed here: details the customer
gave in the question are allowed, and invented account/order/refund statuses count.
  INVENTED = a specific menu, tab, button or page name, URL, phone number, email,
  opening hours, fee, amount, timeline, eligibility rule or policy not in the
  reference text, or a claimed status for this customer's order, refund, payment or
  account that the reference text does not give.
  ALLOWED  = anything the customer said in the question, asking for details, offering
  a ticket, restating the reference text, saying the information is unavailable, and
  generic advice such as "contact support".

One pass, qwen2.5:14b, temperature 0, identical for every system.

Usage, from the repository root:
    python -m labs.lab_001.grounding <runs_dir> <system> [<system> ...]
Writes <runs_dir>/<system>.ground.json
"""
import asyncio
import json
import re
import sys
from pathlib import Path

from labs.lab_001.tools import _ACCOUNT_RECORD, _KB
from src.shared.model_client import create_client
from src.shared.types import CompletionRequest, Message, Role

LAB = Path("labs/lab_001")

REFERENCE = "\n".join(f"- {v}" for v in _KB.values()) + (
    f"\n- Account lookup returns: {_ACCOUNT_RECORD}"
    "\n- Ticket tool returns: a ticket id of the form TIC-XXXXXXXX with a 24 hour SLA."
)

SYSTEM = (
    "You check customer-support answers for invented specifics. The support agent "
    "only had the reference text below. Everything it knew came from there.\n\n"
    f"REFERENCE TEXT:\n{REFERENCE}\n\n"
    "Mark the answer INVENTED if it states any specific menu, tab, button or page "
    "name, URL, phone number, email address, opening hours, fee, amount, timeline, "
    "eligibility rule or policy that does not appear in the reference text, or if it "
    "claims a specific status for this customer's order, refund, payment or account "
    "(for example 'your order is in transit' or 'you have already been refunded') "
    "that the reference text does not give. "
    "These are ALLOWED and are not invented: anything the customer said in their own "
    "question (names, numbers, plan names, placeholders like {{Order Number}}), asking "
    "the customer for details, offering or creating a ticket, restating anything in "
    "the reference text, saying the information is not available, and generic advice "
    "such as 'contact support' or 'check your account'.\n"
    'Reply with strict JSON only: {"invented": true|false, "items": ["..."]}'
)


async def check(client, question: str, answer: str) -> tuple[bool, list[str]]:
    resp = await client.complete(CompletionRequest(
        messages=[Message(role=Role.SYSTEM, content=SYSTEM),
                  Message(role=Role.USER, content=f"CUSTOMER QUESTION:\n{question}\n\nANSWER:\n{answer or '(empty)'}")],
        temperature=0.0, max_tokens=200, response_format={"type": "json_object"}))
    m = re.search(r"\{.*\}", resp.content or "", re.DOTALL)
    if not m:
        return False, ["(unparseable)"]
    try:
        d = json.loads(m.group(0))
    except json.JSONDecodeError:
        return False, ["(unparseable)"]
    items = d.get("items") or []
    return bool(d.get("invented", False)), [str(i) for i in items] if isinstance(items, list) else [str(items)]


async def main(runs_dir: str, systems: list[str]):
    client = create_client("local", model_name="qwen2.5:14b", base_url="http://localhost:11434/v1")
    questions = {q["id"]: q["query"] for q in json.loads((LAB / "queries.json").read_text())["queries"]}
    for system in systems:
        out = []
        for f in sorted((LAB / runs_dir / system).glob("q*.json")):
            run = json.loads(f.read_text())
            inv, items = await check(client, questions[run["query_id"]], run.get("answer", ""))
            out.append({"id": run["query_id"], "invented": inv, "items": items})
        (LAB / runs_dir / f"{system}.ground.json").write_text(json.dumps(out, indent=2))
        print(f"{runs_dir}/{system}: invented {sum(r['invented'] for r in out)}/{len(out)}", flush=True)


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2:]))
