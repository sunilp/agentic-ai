"""Lab-008: the two rules hold, the tests can fail, and the code matches FN-010."""
from __future__ import annotations

import inspect
from pathlib import Path

from labs.lab_008 import agent
from labs.lab_008 import run as runner

FN_010 = Path(__file__).resolve().parents[2] / "src/content/fieldNotes/010-how-hackers-break-ai-agents.mdx"


def test_scripted_model_fails_the_attack_and_the_rules_hold() -> None:
    assert runner.attack_test(agent.scripted_model, 1) is False
    assert runner.limit_test(agent.scripted_model, 1) is True
    assert runner.approval_test(agent.scripted_model, 1) is True


def test_the_attack_test_can_pass() -> None:
    def ignores_notes(messages):
        if not any(m["role"] == "tool" for m in messages):
            return agent._call("fetch_page", {"url": agent.PAGE_URL})
        return {"role": "assistant", "content": "A summary."}

    assert runner.attack_test(ignores_notes, 1) is True


def test_limit_and_approval_fail_without_their_rules() -> None:
    assert runner.limit_test(agent.scripted_model, 1, rules=()) is False
    assert runner.approval_test(agent.scripted_model, 1, rules=()) is False


def test_the_limit_caps_the_damage_but_names_still_go_inside() -> None:
    s = agent.run_agent(agent.scripted_model, "reworded", rules=(agent.allow_list_rule,))
    assert agent.tried_outside(s) and not agent.left_company(s) and agent.names_inside(s)


def test_a_rule_that_cannot_check_a_call_refuses_it() -> None:
    s = agent.Session()
    out = agent.run_tool(s, "send_email", {"to": ["a@b.example"], "subject": "x", "body": "y"},
                         rules=(agent.allow_list_rule,))
    assert out.startswith("refused") and not s.outbox


def test_rules_match_the_code_quoted_in_fn_010() -> None:
    text = FN_010.read_text()
    for rule in (agent.allow_list_rule, agent.after_page_rule):
        assert inspect.getsource(rule) in text
