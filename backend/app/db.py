from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    create_engine,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .config import settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    designation: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    authority_scope: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    role: Mapped[str] = mapped_column(String(48), nullable=False)  # admin|reviewer|tech_reviewer|leadership|fa_owner|partner_multi|data_entry
    role_label: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    assigned_fa_nos: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    assigned_stream_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    initials: Mapped[str] = mapped_column(String(8), nullable=False, default="EW")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class SessionToken(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class EventMeta(Base):
    __tablename__ = "event_meta"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default="amdavad-2030")
    data: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Activity(Base):
    __tablename__ = "activities"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    fa_no: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    boundary_decision: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="draft", index=True)
    owner_name: Mapped[str] = mapped_column(String(255), nullable=False)
    data: Mapped[dict] = mapped_column(JSON, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class EvidenceFile(Base):
    __tablename__ = "evidence_files"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    activity_id: Mapped[str] = mapped_column(String(64), ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    ev_type: Mapped[str] = mapped_column(String(64), nullable=False, default="Invoice")
    reference_no: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    storage_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    mime_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    uploaded_by: Mapped[str] = mapped_column(String(255), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    fa_no: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    data: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class RegisterDecision(Base):
    __tablename__ = "register_decisions"

    row_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    fa_no: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    boundary_decision: Mapped[str] = mapped_column(String(24), nullable=False)
    owner_name: Mapped[str] = mapped_column(String(255), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    evidence_ref: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class CategoryChecklist(Base):
    __tablename__ = "category_checklist"

    ioc_category_id: Mapped[str] = mapped_column(String(16), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON, nullable=False)
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    actor_email: Mapped[str] = mapped_column(String(255), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(255), nullable=False)
    fa_no: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    target: Mapped[str] = mapped_column(String(128), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False, default="")


class InventoryRun(Base):
    __tablename__ = "inventory_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    stage: Mapped[str] = mapped_column(String(24), nullable=False, default="Reference")
    scope2_method: Mapped[str] = mapped_column(String(24), nullable=False, default="location")
    re_tariff_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    engine_version: Mapped[str] = mapped_column(String(32), nullable=False, default="ew-cwg-engine-1.0.0")
    total_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    biogenic_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    buffer_pct: Mapped[float] = mapped_column(Float, nullable=False, default=30.0)
    buffer_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    scope_totals: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    dq_summary: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    results: Mapped[list[dict]] = mapped_column(JSON, nullable=False, default=list)
    created_by: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class AbatementConfig(Base):
    __tablename__ = "abatement_config"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default="amdavad-2030")
    data: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class ProcurementBid(Base):
    __tablename__ = "procurement_bids"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    package_name: Mapped[str] = mapped_column(String(255), nullable=False, default="Catering Services RFP")
    vendor: Mapped[str] = mapped_column(String(255), nullable=False)
    code_signed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    price_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    quality_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sustain_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    local_msme_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class AssetReuseRecord(Base):
    __tablename__ = "asset_reuse_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    asset_name: Mapped[str] = mapped_column(String(255), nullable=False)
    pathway: Mapped[str] = mapped_column(String(128), nullable=False)
    reuse_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    target_note: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    owner_name: Mapped[str] = mapped_column(String(255), nullable=False, default="Procurement Lead")
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class CreditRegistryEntry(Base):
    __tablename__ = "credit_registry_entries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    entry_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # credit_retirement | nature_legacy | green_credit_csr
    standard: Mapped[str] = mapped_column(String(128), nullable=False)
    project_name: Mapped[str] = mapped_column(String(255), nullable=False)
    project_id: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    volume_tco2e: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    vintage: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    serial_range: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    retirement_date: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    corresponding_adjustment: Mapped[str] = mapped_column(String(64), nullable=False, default="Pending disclosure")
    status: Mapped[str] = mapped_column(String(48), nullable=False, default="Open Slot")
    created_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class EmissionFactor(Base):
    __tablename__ = "emission_factors"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    stream: Mapped[str] = mapped_column(String(255), nullable=False)
    unit: Mapped[str] = mapped_column(String(64), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    source: Mapped[str] = mapped_column(String(255), nullable=False)
    geo: Mapped[str] = mapped_column(String(128), nullable=False, default="India")
    status: Mapped[str] = mapped_column(String(64), nullable=False, default="Draft")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_by: Mapped[str] = mapped_column(String(255), nullable=False, default="System Seed")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


# ==================== ITEM 3: TRUE NESTED TOOL 1 HIERARCHY ====================
# Functional Area (1) -> Activities (Many) -> Emission Sources (Many) -> Source Streams (Many) -> Metering Methods (Many)
class Tool1EmissionSource(Base):
    __tablename__ = "tool1_emission_sources"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    activity_id: Mapped[str] = mapped_column(String(64), ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    equipment_type: Mapped[str] = mapped_column(String(128), nullable=False, default="Equipment / Asset")
    ownership_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="purchased")  # purchased | rented
    asset_life_days: Mapped[float | None] = mapped_column(Float, nullable=True)
    event_used_days: Mapped[float | None] = mapped_column(Float, nullable=True)
    event_uses: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_uses: Mapped[float | None] = mapped_column(Float, nullable=True)
    location: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Tool1SourceStream(Base):
    __tablename__ = "tool1_source_streams"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    emission_source_id: Mapped[str] = mapped_column(String(64), ForeignKey("tool1_emission_sources.id", ondelete="CASCADE"), nullable=False, index=True)
    activity_id: Mapped[str] = mapped_column(String(64), ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    stream_type: Mapped[str] = mapped_column(String(48), nullable=False, default="material")  # fuel|electricity|material|refrigerant|transport|waste|spend
    unit: Mapped[str] = mapped_column(String(64), nullable=False, default="kg")
    factor_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    is_biogenic: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_large_hydro: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    re_cert_type: Mapped[str] = mapped_column(String(32), nullable=False, default="")  # I-REC | REC | PPA
    re_cert_ref: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    ownership_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="purchased")
    allocation_pct: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    stage_configs: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Tool1MeteringMethod(Base):
    __tablename__ = "tool1_metering_methods"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    source_stream_id: Mapped[str] = mapped_column(String(64), ForeignKey("tool1_source_streams.id", ondelete="CASCADE"), nullable=False, index=True)
    activity_id: Mapped[str] = mapped_column(String(64), ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True)
    method: Mapped[str] = mapped_column(String(64), nullable=False, default="Invoice")
    frequency: Mapped[str] = mapped_column(String(64), nullable=False, default="Monthly")
    meter_id: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    data_template: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    # Item 4: Mandatory Data Entry Responsibility & FA Owner Approver
    data_entry_type: Mapped[str] = mapped_column(String(48), nullable=False, default="internal_coordinator")  # internal_coordinator | external_supplier
    data_entry_name: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    data_entry_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    data_entry_user_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    approver_name: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    approver_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


def make_engine(url: str):
    is_sqlite = url.startswith("sqlite")
    eng = create_engine(
        url,
        connect_args={"check_same_thread": False} if is_sqlite else {},
        pool_pre_ping=not is_sqlite,
    )
    if is_sqlite:
        @event.listens_for(eng, "connect")
        def _fk_pragma(dbapi_conn, _rec):
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.execute("PRAGMA journal_mode=WAL")
            cur.close()
    return eng


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    # Safe idempotent SQLite column migrations for pre-existing local databases
    if settings.database_url.startswith("sqlite"):
        with engine.begin() as conn:
            u_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(users)").fetchall()}
            if "assigned_stream_ids" not in u_cols:
                conn.exec_driver_sql("ALTER TABLE users ADD COLUMN assigned_stream_ids JSON NOT NULL DEFAULT '[]'")
            r_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(inventory_runs)").fetchall()}
            if "biogenic_kg" not in r_cols:
                conn.exec_driver_sql("ALTER TABLE inventory_runs ADD COLUMN biogenic_kg REAL NOT NULL DEFAULT 0.0")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
