"""Claude client for Lab-001, on the official Anthropic SDK.

The book's provider-neutral `src/shared` AnthropicClient predates two things the
current Claude models require, so this lab carries its own adapter behind the same
`ModelClient` interface:

- Sampling parameters are removed on current models: `temperature` is not sent.
- Thinking is always on for Claude Opus 5.5, and thinking tokens count toward
  `max_tokens`. The harness asks for tiny caps (8 tokens for the classifier, 128
  for the verifier), so this adapter raises every cap to a floor. The prompts still
  ask for one word, strict JSON, or 1 to 3 sentences, so answers stay short.
- A tool-calling assistant turn must be replayed exactly as the API returned it,
  thinking blocks included. The harness's `Message` keeps only the tool calls, so
  the adapter remembers each response's raw content by tool-use id and replays it.

No refusal fallback is configured: a fallback would answer with a different model
and contaminate a comparison of systems on one model. Refusals are recorded on the
response and counted in the run.
"""

from __future__ import annotations

import time
from typing import Any

import anthropic

from src.shared.model_client import ModelClient
from src.shared.types import (
    CompletionRequest,
    CompletionResponse,
    Message,
    Role,
    TokenUsage,
    ToolCall,
    ToolSchema,
)

MAX_TOKENS_FLOOR = 4096


def _tool_param(schema: ToolSchema) -> dict[str, Any]:
    properties: dict[str, Any] = {}
    required: list[str] = []
    for p in schema.parameters:
        prop: dict[str, Any] = {"type": p.type, "description": p.description}
        if p.enum:
            prop["enum"] = p.enum
        properties[p.name] = prop
        if p.required:
            required.append(p.name)
    return {
        "name": schema.name,
        "description": schema.description,
        "input_schema": {"type": "object", "properties": properties, "required": required},
    }


class ClaudeClient(ModelClient):
    def __init__(self, model_name: str, effort: str = "medium"):
        super().__init__(model_name)
        self.effort = effort
        self._client = anthropic.AsyncAnthropic()
        self._raw_turns: dict[str, list[Any]] = {}  # first tool_use id -> raw content
        self.refusals = 0

    def _messages(self, messages: list[Message]) -> tuple[str | None, list[dict[str, Any]]]:
        system: str | None = None
        out: list[dict[str, Any]] = []
        for m in messages:
            if m.role == Role.SYSTEM:
                system = m.content
            elif m.role == Role.TOOL:
                if m.tool_results:
                    blocks = [
                        {
                            "type": "tool_result",
                            "tool_use_id": tr.tool_call_id,
                            "content": tr.content or "(empty)",
                            **({"is_error": True} if not tr.success else {}),
                        }
                        for tr in m.tool_results
                    ]
                else:
                    blocks = [
                        {"type": "tool_result", "tool_use_id": m.tool_call_id, "content": m.content}
                    ]
                out.append({"role": "user", "content": blocks})
            elif m.role == Role.ASSISTANT and m.tool_calls:
                raw = self._raw_turns.get(m.tool_calls[0].id)
                if raw is None:
                    raise RuntimeError("tool-calling turn not produced by this client")
                out.append({"role": "assistant", "content": raw})
            else:
                out.append({"role": m.role.value, "content": m.content or "(empty)"})
        return system, out

    async def complete(self, request: CompletionRequest) -> CompletionResponse:
        start = time.monotonic()
        system, messages = self._messages(request.messages)
        kwargs: dict[str, Any] = {
            "model": self.model_name,
            "max_tokens": max(request.max_tokens or 0, MAX_TOKENS_FLOOR),
            "messages": messages,
            "output_config": {"effort": self.effort},
        }
        if system:
            kwargs["system"] = system
        if request.tools:
            kwargs["tools"] = [_tool_param(t) for t in request.tools]

        response = await self._client.messages.create(**kwargs)
        elapsed = (time.monotonic() - start) * 1000

        if response.stop_reason == "refusal":
            self.refusals += 1

        texts: list[str] = []
        tool_calls: list[ToolCall] = []
        for block in response.content:
            if block.type == "text":
                texts.append(block.text)
            elif block.type == "tool_use":
                tool_calls.append(ToolCall(id=block.id, name=block.name, arguments=block.input))
        if tool_calls:
            self._raw_turns[tool_calls[0].id] = response.content

        usage = response.usage
        return CompletionResponse(
            content="\n".join(texts) if texts else None,
            tool_calls=tool_calls,
            usage=TokenUsage(
                prompt_tokens=usage.input_tokens,
                completion_tokens=usage.output_tokens,
                total_tokens=usage.input_tokens + usage.output_tokens,
            ),
            model=response.model,
            latency_ms=elapsed,
        )
