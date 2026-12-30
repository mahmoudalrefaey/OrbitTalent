from dataclasses import dataclass, field

from app.services.ai.gemini import LLM
from app.services.mail import Mailer, get_mailer
from app.services.storage import Storage


@dataclass(frozen=True)
class WorkerDeps:
    storage: Storage
    llm: LLM
    mailer: Mailer = field(default_factory=get_mailer)
