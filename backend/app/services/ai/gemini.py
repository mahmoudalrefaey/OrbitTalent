"""Gemini access with ordered model fallbacks.

A model that is busy, timed out, rate-limited, retired, or returns output that does not match
the schema hands the request to the next model in the list. If every model fails we raise
AIUnavailable; callers must treat that as "no answer", never as a score (audit BUG-01/02).
"""

import logging
import math
from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal, Protocol, TypeVar

import httpx
from google import genai
from google.genai import errors, types
from pydantic import BaseModel

from app.core.config import get_settings

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

# Transient or model-specific failures: try the next model.
FALLBACK_CODES = {404, 408, 429, 500, 502, 503, 504, 529}

EmbedTask = Literal["RETRIEVAL_QUERY", "RETRIEVAL_DOCUMENT", "SEMANTIC_SIMILARITY"]


class AIUnavailable(Exception):
    """No configured model produced a valid answer."""


@dataclass(frozen=True)
class AIResult[T]:
    value: T
    model: str
    input_tokens: int
    output_tokens: int
    thinking_tokens: int


@dataclass(frozen=True)
class Embeddings:
    vectors: list[list[float]]
    model: str


# A file sent along with the prompt: (bytes, MIME type), e.g. a scanned PDF CV.
Attachment = tuple[bytes, str]


class LLM(Protocol):
    def generate_json(
        self,
        *,
        models: Sequence[str],
        system: str,
        prompt: str,
        schema: type[T],
        attachments: Sequence[Attachment] = (),
    ) -> AIResult[T]: ...

    def embed(self, texts: Sequence[str], task: EmbedTask) -> Embeddings: ...


def _normalise(v: list[float]) -> list[float]:
    # Reduced-dimension Gemini embeddings are not unit length; normalise for cosine.
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


class GeminiLLM:
    EMBED_BATCH = 100

    def __init__(self, api_key: str, timeout_s: int, embedding_model: str, dims: int) -> None:
        self._enabled = bool(api_key)
        self._client = (
            genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(
                    timeout=timeout_s * 1000,
                    retry_options=types.HttpRetryOptions(attempts=1),  # we fall back instead
                ),
            )
            if api_key
            else None
        )
        self._embedding_model = embedding_model
        self._dims = dims

    def _require_client(self) -> genai.Client:
        if self._client is None:
            raise AIUnavailable("AI is not configured (GEMINI_API_KEY is empty).")
        return self._client

    def generate_json(
        self,
        *,
        models: Sequence[str],
        system: str,
        prompt: str,
        schema: type[T],
        attachments: Sequence[Attachment] = (),
    ) -> AIResult[T]:
        client = self._require_client()
        contents: list[types.Part | str] = [
            types.Part.from_bytes(data=data, mime_type=mime) for data, mime in attachments
        ]
        contents.append(prompt)
        for model in models:
            try:
                resp = client.models.generate_content(
                    model=model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system,
                        response_mime_type="application/json",
                        response_schema=schema,
                        temperature=0.2,
                    ),
                )
            except errors.APIError as exc:
                if exc.code in FALLBACK_CODES:
                    log.warning("gemini %s failed (%s); trying next model", model, exc.code)
                    continue
                log.error("gemini %s rejected the request (%s)", model, exc.code)
                raise AIUnavailable(f"The AI service refused the request ({exc.code}).") from exc
            except httpx.HTTPError as exc:
                log.warning("gemini %s transport error (%s); trying next model", model, exc)
                continue

            parsed = resp.parsed
            if not isinstance(parsed, schema):
                log.warning("gemini %s returned output that did not match the schema", model)
                continue
            usage = resp.usage_metadata
            return AIResult(
                value=parsed,
                model=model,
                input_tokens=(usage.prompt_token_count or 0) if usage else 0,
                output_tokens=(usage.candidates_token_count or 0) if usage else 0,
                thinking_tokens=(usage.thoughts_token_count or 0) if usage else 0,
            )
        raise AIUnavailable("Every AI model is busy right now. Try again in a minute.")

    def embed(self, texts: Sequence[str], task: EmbedTask) -> Embeddings:
        client = self._require_client()
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self.EMBED_BATCH):
            batch = list(texts[start : start + self.EMBED_BATCH])
            try:
                resp = client.models.embed_content(
                    model=self._embedding_model,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        output_dimensionality=self._dims, task_type=task
                    ),
                )
            except (errors.APIError, httpx.HTTPError) as exc:
                raise AIUnavailable("The embedding service is unavailable.") from exc
            got = resp.embeddings or []
            if len(got) != len(batch):  # guard: some models merge a list into one vector
                raise AIUnavailable("The embedding service returned an unexpected result.")
            vectors.extend(_normalise(list(e.values or [])) for e in got)
        return Embeddings(vectors=vectors, model=self._embedding_model)


@lru_cache
def get_llm() -> LLM:
    s = get_settings()
    return GeminiLLM(
        api_key=s.gemini_api_key.get_secret_value(),
        timeout_s=s.gemini_timeout_s,
        embedding_model=s.embedding_model,
        dims=s.embedding_dims,
    )
