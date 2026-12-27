from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.errors import forbidden, not_found
from app.models import Workspace
from app.tenancy import DB, HR

router = APIRouter(prefix="/hr/workspace", tags=["hr"])


class WorkspaceOut(BaseModel):
    id: int
    name: str
    role: str


class WorkspaceUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


@router.get("", response_model=WorkspaceOut)
def read_workspace(ctx: HR, db: DB) -> WorkspaceOut:
    ws = db.get(Workspace, ctx.workspace_id)
    if ws is None:
        raise not_found("Workspace not found")
    return WorkspaceOut(id=ws.id, name=ws.name, role=ctx.role)


@router.patch("", response_model=WorkspaceOut)
def rename_workspace(body: WorkspaceUpdate, ctx: HR, db: DB) -> WorkspaceOut:
    if not ctx.is_admin:
        raise forbidden("Only workspace admins can rename the workspace.")
    ws = db.get(Workspace, ctx.workspace_id)
    if ws is None:
        raise not_found("Workspace not found")
    ws.name = body.name.strip()
    return WorkspaceOut(id=ws.id, name=ws.name, role=ctx.role)
