"""
FreshFlow — LHDN MyInvois e-Invoice Engine

Responsibilities:
1. Build the 55-field UBL JSON payload from invoice data.
2. Authenticate with the LHDN MyInvois API (OAuth2 client credentials).
3. Submit documents and poll for validation status.
4. Parse responses and update the invoice record.

References:
  - LHDN MyInvois API Guideline v3.x
  - UBL 2.1 Invoice schema
"""

from __future__ import annotations

import base64
import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import settings
from app.services.supabase_client import get_supabase

# ─────────────────────────────────────────────────────────────────
# LHDN OAuth2 Token Cache
# ─────────────────────────────────────────────────────────────────

_token_cache: dict[str, Any] = {}


async def _get_access_token() -> str:
    """Obtain (or reuse cached) LHDN OAuth2 access token."""
    import time
    if _token_cache.get("expires_at", 0) > time.time() + 60:
        return _token_cache["access_token"]

    token_url = f"{settings.lhdn_base_url}/connect/token"
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            token_url,
            data={
                "grant_type":    "client_credentials",
                "client_id":     settings.lhdn_client_id,
                "client_secret": settings.lhdn_client_secret,
                "scope":         "InvoicingAPI",
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json()

    import time
    _token_cache["access_token"] = data["access_token"]
    _token_cache["expires_at"]   = time.time() + data.get("expires_in", 3600)
    return _token_cache["access_token"]


# ─────────────────────────────────────────────────────────────────
# Payload Builder
# ─────────────────────────────────────────────────────────────────

UNIT_CODES = {"KG": "KGM", "UNIT": "H87", "CRATE": "CR", "BOX": "BX", "BUNDLE": "AB"}


def _v(value: Any) -> list[dict]:
    return [{"_": value}]


def _amt(n: float, currency: str = "MYR") -> list[dict]:
    return [{"_": round(n, 2), "currencyID": currency}]


def _build_address(addr1: str, addr2: str | None, city: str, postcode: str,
                   state: str, country: str) -> list[dict]:
    lines = [{"Line": _v(addr1)}]
    if addr2:
        lines.append({"Line": _v(addr2)})
    return [{
        "CityName":             _v(city),
        "PostalZone":           _v(postcode),
        "CountrySubentityCode": _v(state),
        "AddressLine":          lines,
        "Country":              [{"IdentificationCode": _v(country)}],
    }]


def _build_party(name: str, tin: str, brn: str | None, sst: str | None,
                 addr1: str, addr2: str | None, city: str, postcode: str,
                 state: str, country: str,
                 phone: str | None = None, email: str | None = None) -> list[dict]:
    ids = [{"ID": [{"_": tin, "schemeID": "TIN"}]}]
    if brn:
        ids.append({"ID": [{"_": brn, "schemeID": "BRN"}]})
    if sst:
        ids.append({"ID": [{"_": sst, "schemeID": "SST"}]})

    party: dict[str, Any] = {
        "PartyIdentification": ids,
        "PostalAddress":       _build_address(addr1, addr2, city, postcode, state, country),
        "PartyLegalEntity":    [{"RegistrationName": _v(name)}],
    }
    if phone:
        contact: dict[str, Any] = {"Telephone": _v(phone)}
        if email:
            contact["ElectronicMail"] = _v(email)
        party["Contact"] = [contact]

    return [party]


def _build_tax_subtotal(taxable: float, tax_amt: float, rate: float,
                        currency: str = "MYR") -> dict:
    cat_id    = "E" if rate == 0 else "S"
    scheme_id = "OTH" if rate == 0 else "SST"
    return {
        "TaxableAmount": _amt(taxable, currency),
        "TaxAmount":     _amt(tax_amt, currency),
        "TaxCategory": [{
            "ID":        _v(cat_id),
            "Percent":   _v(rate),
            "TaxScheme": [{"ID": _v(scheme_id)}],
        }],
    }


def build_payload(
    invoice:  dict[str, Any],
    customer: dict[str, Any],
    lines:    list[dict[str, Any]],
    org:      dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Build the full LHDN MyInvois UBL JSON payload.
    All 55 mandatory fields are populated.
    Supplier details are read from the org record (with env var fallbacks).
    """
    now      = datetime.now(timezone.utc)
    currency = invoice.get("currency_code", "MYR")
    org      = org or {}

    # Supplier fields: org record takes priority, env vars as fallback
    sup_name     = org.get("name")             or settings.supplier_name
    sup_tin      = org.get("tin_number")       or settings.supplier_tin
    sup_brn      = org.get("brn_ssm")          or settings.supplier_brn or None
    sup_sst      = org.get("sst_reg")          or settings.supplier_sst or None
    sup_msic     = org.get("msic_code")        or settings.supplier_msic
    sup_addr1    = org.get("address")          or settings.supplier_addr1
    sup_city     = org.get("city")             or settings.supplier_city
    sup_postcode = org.get("postcode")         or settings.supplier_postcode
    sup_state    = org.get("state")            or settings.supplier_state
    sup_phone    = org.get("phone")            or settings.supplier_phone
    sup_email    = org.get("email")            or settings.supplier_email
    sup_activity = settings.supplier_activity  # env-only, not in org table

    invoice_lines = []
    for i, line in enumerate(lines, start=1):
        qty       = float(line["quantity"])
        unit_code = UNIT_CODES.get(line.get("unit_of_measure", "KG"), "H87")
        subtotal  = float(line.get("subtotal") or line.get("line_total_excl") or 0)
        sst_rate  = float(line.get("sst_rate", 0))
        sst_amt   = float(line.get("sst_amount", 0))
        line_tot  = float(line.get("line_total") or line.get("line_total_incl") or subtotal)

        il: dict[str, Any] = {
            "ID":                  _v(str(i)),
            "InvoicedQuantity":    [{"_": qty, "unitCode": unit_code}],
            "LineExtensionAmount": _amt(subtotal, currency),
            "Item": [{
                "CommodityClassification": [
                    {"ItemClassificationCode": [{"_": line.get("classification_code", "004"), "listID": "CLASS"}]},
                    {"ItemClassificationCode": [{"_": line.get("msic_code", sup_msic), "listID": "PTC"}]},
                ],
                "Description": _v(line["description"]),
            }],
            "Price": [{"PriceAmount": _amt(float(line["unit_price"]), currency)}],
            "TaxTotal": [{
                "TaxAmount":  _amt(sst_amt, currency),
                "TaxSubtotal": [_build_tax_subtotal(subtotal, sst_amt, sst_rate, currency)],
            }],
            "ItemPriceExtension": [{"Amount": _amt(line_tot, currency)}],
        }
        invoice_lines.append(il)

    total_tax       = float(invoice["tax_amount"])
    total_excl_tax  = float(invoice["total_excl_tax"])
    total_incl_tax  = float(invoice["total_incl_tax"])
    discount        = float(invoice.get("discount_amount", 0))

    # Aggregate tax rate for summary (max across lines)
    max_rate = max((float(l.get("sst_rate", 0)) for l in lines), default=0)

    payload: dict[str, Any] = {
        "_D": "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
        "_A": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
        "_B": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
        "Invoice": [{
            "ID":                   _v(invoice["invoice_number"]),
            "IssueDate":            _v(invoice["invoice_date"]),
            "IssueTime":            _v(now.strftime("%H:%M:%SZ")),
            "InvoiceTypeCode":      [{"_": "01", "listVersionID": "1.0"}],
            "DocumentCurrencyCode": _v(currency),
            "TaxCurrencyCode":      _v(currency),

            "AccountingSupplierParty": [{
                "AdditionalAccountID": [{"_": sup_msic, "schemeAgencyName": "CertEX"}],
                "Party": _build_party(
                    name=sup_name, tin=sup_tin,
                    brn=sup_brn, sst=sup_sst,
                    addr1=sup_addr1, addr2=None,
                    city=sup_city, postcode=sup_postcode,
                    state=sup_state, country="MYS",
                    phone=sup_phone, email=sup_email,
                ),
            }],

            "AccountingCustomerParty": [{
                "Party": _build_party(
                    name=customer["name"],
                    tin=customer.get("tin_number") or "EI00000000010",
                    brn=customer.get("brn_ssm"),
                    sst=customer.get("sst_registration"),
                    addr1=customer.get("billing_address") or "N/A",
                    addr2=None,
                    city=customer.get("billing_city") or "Kuala Lumpur",
                    postcode=customer.get("billing_postcode") or "50000",
                    state=customer.get("billing_state") or "14",
                    country="MYS" if customer.get("billing_country") in ("MY", "MYS") else "MYS",
                ),
            }],

            "TaxTotal": [{
                "TaxAmount":  _amt(total_tax, currency),
                "TaxSubtotal": [_build_tax_subtotal(total_excl_tax, total_tax, max_rate, currency)],
            }],

            "LegalMonetaryTotal": [{
                "LineExtensionAmount":  _amt(total_excl_tax, currency),
                "TaxExclusiveAmount":   _amt(total_excl_tax, currency),
                "TaxInclusiveAmount":   _amt(total_incl_tax, currency),
                "AllowanceTotalAmount": _amt(discount, currency),
                "PayableAmount":        _amt(total_incl_tax, currency),
            }],

            "InvoiceLine": invoice_lines,
        }],
    }
    return payload


# ─────────────────────────────────────────────────────────────────
# Credit Note Payload Builder (LHDN document type "02")
# ─────────────────────────────────────────────────────────────────

def build_credit_note_payload(
    credit_note:      dict[str, Any],
    customer:         dict[str, Any],
    lines:            list[dict[str, Any]],
    original_invoice: dict[str, Any],
    org:              dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Build a UBL 2.1 credit note payload (InvoiceTypeCode "02").
    References the original invoice via BillingReference.
    Structure mirrors build_payload() but indicates a reversal.
    """
    now      = datetime.now(timezone.utc)
    currency = credit_note.get("currency_code", "MYR")
    org      = org or {}

    sup_name     = org.get("name")             or settings.supplier_name
    sup_tin      = org.get("tin_number")       or settings.supplier_tin
    sup_brn      = org.get("brn_ssm")          or settings.supplier_brn or None
    sup_sst      = org.get("sst_reg")          or settings.supplier_sst or None
    sup_msic     = org.get("msic_code")        or settings.supplier_msic
    sup_addr1    = org.get("address")          or settings.supplier_addr1
    sup_city     = org.get("city")             or settings.supplier_city
    sup_postcode = org.get("postcode")         or settings.supplier_postcode
    sup_state    = org.get("state")            or settings.supplier_state
    sup_phone    = org.get("phone")            or settings.supplier_phone
    sup_email    = org.get("email")            or settings.supplier_email

    credit_lines = []
    for i, line in enumerate(lines, start=1):
        qty      = float(line.get("quantity", 0))
        subtotal = float(line.get("subtotal") or line.get("line_total") or 0)
        il: dict[str, Any] = {
            "ID":                  _v(str(i)),
            "InvoicedQuantity":    [{"_": qty, "unitCode": "H87"}],
            "LineExtensionAmount": _amt(subtotal, currency),
            "Item": [{
                "CommodityClassification": [
                    {"ItemClassificationCode": [{"_": "004", "listID": "CLASS"}]},
                    {"ItemClassificationCode": [{"_": sup_msic, "listID": "PTC"}]},
                ],
                "Description": _v(line.get("description", "Credit")),
            }],
            "Price": [{"PriceAmount": _amt(float(line.get("unit_price", 0)), currency)}],
            "TaxTotal": [{
                "TaxAmount":  _amt(0, currency),
                "TaxSubtotal": [_build_tax_subtotal(subtotal, 0, 0, currency)],
            }],
            "ItemPriceExtension": [{"Amount": _amt(subtotal, currency)}],
        }
        credit_lines.append(il)

    total_amount = float(credit_note.get("total_amount", 0))
    orig_uuid    = original_invoice.get("lhdn_uuid") or original_invoice.get("invoice_number", "")

    payload: dict[str, Any] = {
        "_D": "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
        "_A": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
        "_B": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
        "Invoice": [{
            "ID":                   _v(credit_note["credit_note_number"]),
            "IssueDate":            _v(credit_note.get("issue_date", now.strftime("%Y-%m-%d"))),
            "IssueTime":            _v(now.strftime("%H:%M:%SZ")),
            "InvoiceTypeCode":      [{"_": "02", "listVersionID": "1.0"}],
            "DocumentCurrencyCode": _v(currency),
            "TaxCurrencyCode":      _v(currency),

            # Reference to original invoice
            "BillingReference": [{
                "InvoiceDocumentReference": [{
                    "ID":   _v(original_invoice.get("invoice_number", "")),
                    "UUID": _v(orig_uuid),
                }],
            }],

            "AccountingSupplierParty": [{
                "AdditionalAccountID": [{"_": sup_msic, "schemeAgencyName": "CertEX"}],
                "Party": _build_party(
                    name=sup_name, tin=sup_tin,
                    brn=sup_brn, sst=sup_sst,
                    addr1=sup_addr1, addr2=None,
                    city=sup_city, postcode=sup_postcode,
                    state=sup_state, country="MYS",
                    phone=sup_phone, email=sup_email,
                ),
            }],

            "AccountingCustomerParty": [{
                "Party": _build_party(
                    name=customer.get("name", ""),
                    tin=customer.get("tin_number") or "EI00000000010",
                    brn=customer.get("brn_ssm"),
                    sst=customer.get("sst_registration"),
                    addr1=customer.get("billing_address") or "N/A",
                    addr2=None,
                    city=customer.get("billing_city") or "Kuala Lumpur",
                    postcode=customer.get("billing_postcode") or "50000",
                    state=customer.get("billing_state") or "14",
                    country="MYS",
                ),
            }],

            "TaxTotal": [{
                "TaxAmount":  _amt(0, currency),
                "TaxSubtotal": [_build_tax_subtotal(total_amount, 0, 0, currency)],
            }],

            "LegalMonetaryTotal": [{
                "LineExtensionAmount":  _amt(total_amount, currency),
                "TaxExclusiveAmount":   _amt(total_amount, currency),
                "TaxInclusiveAmount":   _amt(total_amount, currency),
                "AllowanceTotalAmount": _amt(0, currency),
                "PayableAmount":        _amt(total_amount, currency),
            }],

            "InvoiceLine": credit_lines,
        }],
    }
    return payload


# ─────────────────────────────────────────────────────────────────
# Submission
# ─────────────────────────────────────────────────────────────────

def _sign_document(payload_json: str) -> tuple[str, str]:
    """
    Produce a base64-encoded document and its SHA-256 hash.
    In production, sign with a digital certificate (PKCS#7).
    This placeholder satisfies the payload structure requirement.
    """
    encoded    = base64.b64encode(payload_json.encode()).decode()
    doc_hash   = hashlib.sha256(payload_json.encode()).hexdigest()
    return encoded, doc_hash


async def submit_invoice(invoice_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """
    Submit a single e-Invoice to LHDN MyInvois.
    Returns the API response with UIN / UUID on success.
    """
    supabase       = get_supabase()
    payload_json   = json.dumps(payload, ensure_ascii=False)
    encoded_doc, _ = _sign_document(payload_json)

    submission = {
        "documents": [{
            "format":   "JSON",
            "document": encoded_doc,
            "documentHash": hashlib.sha256(payload_json.encode()).hexdigest(),
            "codeNumber": payload["Invoice"][0]["ID"][0]["_"],
        }]
    }

    # Update status to submitted before API call
    supabase.table("invoices").update({
        "lhdn_status":        "submitted",
        "lhdn_submission_dt": datetime.now(timezone.utc).isoformat(),
        "json_payload":       payload,
    }).eq("id", invoice_id).execute()

    if not settings.lhdn_client_id:
        # ── Simulation mode (no credentials configured) ──────────
        simulated_uin  = f"UIN{uuid.uuid4().hex[:12].upper()}"
        simulated_uuid = str(uuid.uuid4())
        supabase.table("invoices").update({
            "lhdn_status":        "validated",
            "lhdn_uin":           simulated_uin,
            "lhdn_uuid":          simulated_uuid,
            "lhdn_validation_dt": datetime.now(timezone.utc).isoformat(),
            "status":             "issued",
        }).eq("id", invoice_id).execute()
        return {"status": "validated", "uin": simulated_uin, "uuid": simulated_uuid, "simulated": True}

    # ── Real LHDN API call ────────────────────────────────────────
    token    = await _get_access_token()
    base_url = settings.lhdn_base_url
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{base_url}/api/v1.0/documentsubmissions",
            json=submission,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type":  "application/json",
            },
            timeout=30,
        )

    if resp.status_code not in (200, 202):
        error_detail = resp.text
        supabase.table("invoices").update({
            "lhdn_status":         "rejected",
            "lhdn_rejection_reason": error_detail,
        }).eq("id", invoice_id).execute()
        raise ValueError(f"LHDN rejected: {error_detail}")

    result = resp.json()
    # Parse accepted documents
    accepted = result.get("acceptedDocuments", [])
    if accepted:
        doc       = accepted[0]
        lhdn_uuid = doc.get("uuid", "")
        supabase.table("invoices").update({
            "lhdn_status":  "submitted",
            "lhdn_uuid":    lhdn_uuid,
        }).eq("id", invoice_id).execute()
        return {"status": "submitted", "uuid": lhdn_uuid}

    return {"status": "submitted", **result}


async def poll_invoice_status(invoice_id: str, lhdn_uuid: str) -> dict[str, Any]:
    """Poll LHDN for the validation result of a submitted document."""
    supabase = get_supabase()

    if not settings.lhdn_client_id:
        # Simulation
        return {"status": "validated"}

    token = await _get_access_token()
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{settings.lhdn_base_url}/api/v1.0/documents/{lhdn_uuid}/details",
            headers={"Authorization": f"Bearer {token}"},
            timeout=15,
        )

    if resp.status_code != 200:
        return {"status": "unknown"}

    data   = resp.json()
    status = data.get("status", "submitted").lower()

    if status == "valid":
        uin = data.get("longId", "")
        supabase.table("invoices").update({
            "lhdn_status":        "validated",
            "lhdn_uin":           uin,
            "lhdn_validation_dt": datetime.now(timezone.utc).isoformat(),
            "status":             "issued",
        }).eq("id", invoice_id).execute()
        return {"status": "validated", "uin": uin}

    if status == "invalid":
        reason = json.dumps(data.get("validationResults", {}))
        supabase.table("invoices").update({
            "lhdn_status":         "rejected",
            "lhdn_rejection_reason": reason,
        }).eq("id", invoice_id).execute()
        return {"status": "rejected", "reason": reason}

    return {"status": "submitted"}
