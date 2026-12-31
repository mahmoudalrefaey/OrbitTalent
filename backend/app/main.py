"""Orbit Talent API entrypoint."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.errors import REJOIN_HEADER
from app.core.headers import SecurityHeaders
from app.core.limits import BodySizeLimit
from app.core.logging import configure_logging
from app.routers import (
    contact,
    health,
    hr_automation,
    hr_candidates,
    hr_insights,
    hr_jobs,
    hr_pipeline,
    hr_workspace,
    internal,
    me,
    me_coach,
    me_cv_maker,
    me_profile,
    public_profile,
)


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(json_lines=settings.is_production, level=settings.log_level)
    app = FastAPI(
        title="Orbit Talent API",
        version="0.1.0",
        # Interactive docs only outside production.
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,  # Bearer tokens, no cookies
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Total-Count", REJOIN_HEADER],
    )
    app.add_middleware(BodySizeLimit, max_bytes=settings.upload_max_request_bytes)
    # Outermost, so even a 413 or a CORS preflight carries them.
    app.add_middleware(SecurityHeaders, hsts=settings.is_production)
    for router in (
        health.router,
        me.router,
        me_cv_maker.router,
        me_coach.router,
        me_profile.router,
        public_profile.router,
        contact.router,
        hr_workspace.router,
        hr_jobs.router,
        # Fixed paths (/candidates/search, /compare, /bulk) before /candidates/{id}.
        hr_insights.router,
        hr_pipeline.router,
        hr_candidates.router,
        hr_automation.router,
    ):
        app.include_router(router, prefix="/api")
    app.include_router(internal.router)
    return app


app = create_app()
