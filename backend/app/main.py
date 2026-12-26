from contextlib import asynccontextmanager
import time
import uuid
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import settings
from .db import engine, init_db
from .routes import audit, auth, data, evidence, register_engine, tool1_hierarchy, tool2, tools345


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Amdavad 2030 Event Sustainability & Carbon OS API",
    version="1.0.0",
    description="Production-grade FastAPI backend (SQLite local, Postgres-ready via DATABASE_URL) for Amdavad 2030 CWG.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Content-SHA256", "X-Request-ID", "Content-Disposition"],
)


MAX_BODY_BYTES = 30 * 1024 * 1024  # 30 MB guard (modeled on CCTS-VERSION-2.0)


@app.middleware("http")
async def security_and_trace_headers(request: Request, call_next):
    cl = request.headers.get("content-length")
    if cl and cl.isdigit() and int(cl) > MAX_BODY_BYTES:
        return JSONResponse(status_code=413, content={"detail": "Request body exceeds 30 MB limit."})
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(auth.router)
app.include_router(data.router)
app.include_router(evidence.router)
app.include_router(audit.router)
app.include_router(register_engine.router)
app.include_router(tool1_hierarchy.router)
app.include_router(tool2.router)
app.include_router(tools345.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "amdavad-2030-carbon-os", "version": "1.0.0"}


@app.get("/ready")
def ready():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {
        "status": "ready",
        "database": engine.dialect.name,
        "service": "amdavad-2030-carbon-os",
    }
