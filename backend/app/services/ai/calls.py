"""AI calls made by background work: quota guard, answer cache and cost estimate."""

import hashlib
import json
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AICache
from app.services import quotas
from app.services.ai.gemini import LLM, AIResult
from app.services.queue import Defer


@contextmanager
def worker_quota(limits: list[quotas.Limit]) -> Iterator[None]:
    """Reserve AI quota inside a queue job; a full allowance postpones the job."""
    try:
        with quotas.reserved(limits):
            yield
    except HTTPException as exc:
        if exc.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            raise Defer(str(exc.detail), until=timedelta(minutes=15)) from exc
        raise


def estimate_cost(model: str, input_tokens: int, output_tokens: int) -> float:
    price = get_settings().model_prices_usd_per_mtok.get(model)
    if not price:
        return 0.0
    return round(input_tokens * price[0] / 1e6 + output_tokens * price[1] / 1e6, 6)


@dataclass(frozen=True)
class Answer[T]:
    result: AIResult[T]
    cached: bool
    cost_usd: float


def cache_key(owner: str, purpose: str, models: Sequence[str], version: str, *parts: str) -> str:
    h = hashlib.sha256()
    for part in (owner, purpose, ",".join(models), version, *parts):
        h.update(part.encode())
        h.update(b"\x00")
    return h.hexdigest()


def cached_json[T: BaseModel](
    db: Session,
    llm: LLM,
    *,
    owner: str,
    purpose: str,
    version: str,
    models: Sequence[str],
    system: str,
    prompt: str,
    schema: type[T],
    limits: list[quotas.Limit],
) -> Answer[T]:
    key = cache_key(owner, purpose, models, version, system, prompt)
    hit = db.get(AICache, key)
    if hit is not None:
        try:
            value = schema.model_validate(hit.value)
        except ValueError:
            value = None
        if value is not None:
            res = AIResult(value, hit.model, hit.input_tokens, hit.output_tokens, 0)
            return Answer(res, cached=True, cost_usd=0.0)
    with worker_quota(limits):
        res = llm.generate_json(models=models, system=system, prompt=prompt, schema=schema)
    db.execute(
        insert(AICache)
        .values(
            key=key,
            purpose=purpose,
            owner=owner,
            model=res.model,
            value=json.loads(res.value.model_dump_json()),
            input_tokens=res.input_tokens,
            output_tokens=res.output_tokens + res.thinking_tokens,
        )
        .on_conflict_do_nothing(index_elements=["key"])
    )
    cost = estimate_cost(res.model, res.input_tokens, res.output_tokens + res.thinking_tokens)
    return Answer(res, cached=False, cost_usd=cost)
