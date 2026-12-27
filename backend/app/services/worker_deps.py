from dataclasses import dataclass

from app.services.ai.gemini import LLM
from app.services.storage import Storage


@dataclass(frozen=True)
class WorkerDeps:
    storage: Storage
    llm: LLM
