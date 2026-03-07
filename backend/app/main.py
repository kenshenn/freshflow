"""
FreshFlow IMS — Python Backend (FastAPI)
Handles LHDN MyInvois API calls, FEFO allocation, and Gemini AI insights.
The Next.js frontend proxies sensitive operations here.
"""

import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.routers import invoices, batches, lhdn, ai_insights, stores, organizations, payments, margins, purchase_orders, credit_notes, product_categories, delivery_notes, notifications, warehouses, whatsapp, portal, price_history as price_history_router, invoice_templates, supplier_payments

logger = logging.getLogger("freshflow")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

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


# ── Request logging middleware ────────────────────────────────────
@app.middleware("http")
async def log_requests(request: Request, call_next):
    rid = str(uuid.uuid4())[:8]
    t0  = time.time()
    response = await call_next(request)
    ms  = round((time.time() - t0) * 1000)
    logger.info(f"[{rid}] {request.method} {request.url.path} → {response.status_code} ({ms}ms)")
    return response


# ── Routers ───────────────────────────────────────────────────────
app.include_router(organizations.router, prefix="/api/organizations", tags=["Organizations"])
app.include_router(invoices.router,      prefix="/api/invoices",      tags=["Invoices"])
app.include_router(batches.router,       prefix="/api/batches",       tags=["Stock Batches"])
app.include_router(lhdn.router,          prefix="/api/lhdn",          tags=["LHDN MyInvois"])
app.include_router(ai_insights.router,   prefix="/api/ai",            tags=["AI Insights"])
app.include_router(stores.router,        prefix="/api/stores",        tags=["Stores"])
app.include_router(payments.router,      prefix="/api/payments",      tags=["Payments"])
app.include_router(margins.router,         prefix="/api/margins",          tags=["Margins"])
app.include_router(purchase_orders.router, prefix="/api/purchase-orders",  tags=["Purchase Orders"])
app.include_router(credit_notes.router,        prefix="/api/credit-notes",         tags=["Credit Notes"])
app.include_router(product_categories.router,  prefix="/api/product-categories",   tags=["Product Categories"])
app.include_router(delivery_notes.router,      prefix="/api/delivery-notes",       tags=["Delivery Notes"])
app.include_router(notifications.router,       prefix="/api/notifications",         tags=["Notifications"])
app.include_router(warehouses.router,          prefix="/api/warehouses",            tags=["Warehouses"])
app.include_router(whatsapp.router,            prefix="/api/whatsapp",              tags=["WhatsApp"])
app.include_router(portal.router,              prefix="/api",                       tags=["Portal"])
app.include_router(price_history_router.router,  prefix="/api/price-history",          tags=["Price History"])
app.include_router(invoice_templates.router,     prefix="/api/invoice-templates",      tags=["Invoice Templates"])
app.include_router(supplier_payments.router,     prefix="/api/supplier-payments",      tags=["Supplier Payments"])


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "FreshFlow IMS API"}
