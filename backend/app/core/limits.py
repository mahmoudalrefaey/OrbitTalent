"""Request body size limit, enforced from headers before the body is read."""

import json

from starlette.types import ASGIApp, Receive, Scope, Send


class BodySizeLimit:
    """Rejects bodies larger than max_bytes (413), and bodies without a Content-Length
    (411), so an upload can't stream an unbounded body into the multipart parser."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD", "OPTIONS", "DELETE"):
            await self.app(scope, receive, send)
            return
        headers = dict(scope["headers"])
        raw = headers.get(b"content-length")
        if raw is None:
            if b"transfer-encoding" in headers:
                await _reply(send, 411, "Content-Length is required.")
                return
        else:
            try:
                size = int(raw)
            except ValueError:
                size = self.max_bytes + 1
            if size > self.max_bytes:
                mb = self.max_bytes // (1024 * 1024)
                await _reply(send, 413, f"Request too large. Send at most {mb} MB at a time.")
                return
        await self.app(scope, receive, send)


async def _reply(send: Send, code: int, detail: str) -> None:
    body = json.dumps({"detail": detail}).encode()
    await send(
        {
            "type": "http.response.start",
            "status": code,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})
