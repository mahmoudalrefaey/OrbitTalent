"""GeminiLLM fallback behaviour, with the SDK client replaced by a scripted fake (no network)."""

from types import SimpleNamespace

import httpx2
import pytest
from google.genai import errors
from pydantic import BaseModel

from app.services.ai.gemini import AIUnavailable, GeminiLLM


class Out(BaseModel):
    answer: str


def _err(cls, code):
    return cls(code, {"error": {"code": code, "message": "x", "status": "X"}})


class ScriptedModels:
    def __init__(self, script):
        self.script = list(script)
        self.calls: list[str] = []

    def generate_content(self, *, model, contents, config):
        self.calls.append(model)
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        usage = SimpleNamespace(
            prompt_token_count=10, candidates_token_count=3, thoughts_token_count=None
        )
        return SimpleNamespace(parsed=step, usage_metadata=usage)

    def embed_content(self, *, model, contents, config):
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return SimpleNamespace(embeddings=[SimpleNamespace(values=v) for v in step])


def _llm(script):
    llm = GeminiLLM(api_key="test", timeout_s=5, embedding_model="emb", dims=2)
    models = ScriptedModels(script)
    llm._client = SimpleNamespace(models=models)
    return llm, models


def test_falls_back_on_busy_and_timeout():
    llm, models = _llm(
        [_err(errors.ServerError, 503), _err(errors.ServerError, 504), Out(answer="ok")]
    )
    res = llm.generate_json(models=["a", "b", "c"], system="s", prompt="p", schema=Out)
    assert res.value.answer == "ok" and res.model == "c" and models.calls == ["a", "b", "c"]
    assert res.input_tokens == 10 and res.thinking_tokens == 0


def test_falls_back_when_the_connection_times_out():
    llm, _ = _llm([httpx2.ReadTimeout("slow"), Out(answer="ok")])
    assert llm.generate_json(models=["a", "b"], system="s", prompt="p", schema=Out).model == "b"


def test_falls_back_on_rate_limit_and_retired_model():
    llm, _ = _llm([_err(errors.ClientError, 429), _err(errors.ClientError, 404), Out(answer="ok")])
    assert (
        llm.generate_json(models=["a", "b", "c"], system="s", prompt="p", schema=Out).model == "c"
    )


def test_falls_back_when_output_does_not_match_schema():
    llm, _ = _llm([None, Out(answer="ok")])
    assert llm.generate_json(models=["a", "b"], system="s", prompt="p", schema=Out).model == "b"


def test_bad_request_stops_immediately():
    llm, models = _llm([_err(errors.ClientError, 400), Out(answer="never")])
    with pytest.raises(AIUnavailable):
        llm.generate_json(models=["a", "b"], system="s", prompt="p", schema=Out)
    assert models.calls == ["a"]


def test_all_models_failing_raises_unavailable():
    llm, _ = _llm([_err(errors.ServerError, 503), _err(errors.ServerError, 503)])
    with pytest.raises(AIUnavailable):
        llm.generate_json(models=["a", "b"], system="s", prompt="p", schema=Out)


def test_missing_key_raises_unavailable():
    llm = GeminiLLM(api_key="", timeout_s=5, embedding_model="emb", dims=2)
    with pytest.raises(AIUnavailable):
        llm.generate_json(models=["a"], system="s", prompt="p", schema=Out)


def test_embeddings_are_normalised():
    llm, _ = _llm([[[3.0, 4.0], [0.0, 2.0]]])
    out = llm.embed(["a", "b"], task="RETRIEVAL_QUERY")
    assert out.vectors == [[0.6, 0.8], [0.0, 1.0]]


def test_embedding_count_mismatch_is_rejected():
    # gemini-embedding-2 merges a list of texts into one vector; never accept that silently.
    llm, _ = _llm([[[1.0, 0.0]]])
    with pytest.raises(AIUnavailable):
        llm.embed(["a", "b"], task="RETRIEVAL_QUERY")
