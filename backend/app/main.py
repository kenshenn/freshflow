"""
FreshFlow IMS — Python Backend (FastAPI)
Handles LHDN MyInvois API calls, FEFO allocation, and Gemini AI insights.
The Next.js frontend proxies sensitive operations here.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import invoices, batches, lhdn, ai_insights, stores, organizations

app = FastAPI(
    title="FreshFlow IMS API",
    description="Malaysian fresh produce wholesale inventory — LHDN MyInvois 2026 backend",
    version="1.0.0",
)

# ── CORS ──────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001", "https://freshflow.vercel.app"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────
app.include_router(organizations.router, prefix="/api/organizations", tags=["Organizations"])
app.include_router(invoices.router,      prefix="/api/invoices",      tags=["Invoices"])
app.include_router(batches.router,       prefix="/api/batches",       tags=["Stock Batches"])
app.include_router(lhdn.router,          prefix="/api/lhdn",          tags=["LHDN MyInvois"])
app.include_router(ai_insights.router,   prefix="/api/ai",            tags=["AI Insights"])
app.include_router(stores.router,        prefix="/api/stores",        tags=["Stores"])


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "FreshFlow IMS API"}
