from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict
import httpx
import hashlib
import hmac
import re
import smtplib
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Optional
import urllib.parse
import sqlite3
from datetime import datetime, timezone
import uuid

from intent_agent import extract_intent
from memory import save_intent, list_intents, delete_intent, search_intents, update_intent
from payment_optimizer import optimize_payment
from voice_agent import router as voice_router


# ── Settings ──────────────────────────────────────────────────────────────
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    SERPAPI_KEY: str = ""
    PINE_LABS_MERCHANT_ID: str = ""
    PINE_LABS_ACCESS_CODE: str = ""
    PINE_LABS_WORKING_KEY: str = ""
    PINE_LABS_BASE_URL: str = "https://uat.pinelabs.com"
    PINE_LABS_MODE: str = "auto"
    PINE_LABS_PROVIDER: str = "legacy"
    PINE_LABS_API_BASE: str = "https://pluraluat.v2.pinepg.in"
    PINE_LABS_CLIENT_ID: str = ""
    PINE_LABS_CLIENT_SECRET: str = ""
    PINE_LABS_ACCESS_TOKEN: str = ""
    FRONTEND_URL: str = "http://localhost:5174"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    EMAIL_SENDER: str = ""
    EMAIL_PASSWORD: str = ""
    EMAIL_RECIPIENT: str = ""
    EMAIL_SMTP_HOST: str = "smtp.gmail.com"
    EMAIL_SMTP_PORT: int = 587
    AUTH_SALT: str = "change_me"


settings = Settings()

app = FastAPI(title="ShopAgent", version="1.0.0")
app.include_router(voice_router)

# ── Simple SQLite storage (local dev) ────────────────────────────────────
DB_PATH = "shopagent.db"


def _db_connect():
    return sqlite3.connect(DB_PATH)


def _db_init():
    with _db_connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                pine_labs_order_id TEXT,
                status TEXT NOT NULL,
                amount REAL NOT NULL,
                product_title TEXT,
                product_thumbnail TEXT,
                product_link TEXT,
                source TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        cols = {row[1] for row in conn.execute("PRAGMA table_info(orders)").fetchall()}
        if "product_thumbnail" not in cols:
            conn.execute("ALTER TABLE orders ADD COLUMN product_thumbnail TEXT")
        if "product_link" not in cols:
            conn.execute("ALTER TABLE orders ADD COLUMN product_link TEXT")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS price_history (
                id TEXT PRIMARY KEY,
                intent_id TEXT NOT NULL,
                price REAL NOT NULL,
                price_str TEXT,
                source TEXT,
                collected_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


_db_init()


def _update_order_status(order_id: str, status: str, pine_labs_order_id: Optional[str] = None) -> None:
    with _db_connect() as conn:
        if pine_labs_order_id:
            conn.execute(
                "UPDATE orders SET status = ?, pine_labs_order_id = ? WHERE id = ?",
                (status, pine_labs_order_id, order_id),
            )
        else:
            conn.execute(
                "UPDATE orders SET status = ? WHERE id = ?",
                (status, order_id),
            )
        conn.commit()

# Allow localhost/127.0.0.1 on any port for dev ergonomics.
# Keep a strict explicit origin for non-localhost via FRONTEND_URL.
LOCALHOST_ORIGIN_REGEX = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL],
    allow_origin_regex=LOCALHOST_ORIGIN_REGEX,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Schemas ───────────────────────────────────────────────────────────────
class SearchRequest(BaseModel):
    query: str
    max_results: int = 20


class ProductResult(BaseModel):
    title: str
    price: float
    price_str: str
    source: str
    link: str
    thumbnail: Optional[str] = None
    rating: Optional[float] = None
    reviews: Optional[int] = None
    delivery: Optional[str] = None


class CheckoutRequest(BaseModel):
    product_title: str
    price: float
    source: str
    product_link: str
    product_thumbnail: Optional[str] = None
    customer_name: str
    customer_email: str
    customer_phone: str
    preferred_payment_method: Optional[str] = None


class AgentRecommendRequest(BaseModel):
    query: str
    max_results: int = 20


class IntentExtractRequest(BaseModel):
    raw_input: str
    product_url: Optional[str] = None


class IntentSaveRequest(BaseModel):
    intent: dict
    user_id: str = "demo"


class IntentSearchRequest(BaseModel):
    query: str
    user_id: Optional[str] = None
    top_k: int = 5


class IntentUpdateRequest(BaseModel):
    intent_id: str
    fields: dict


class IntentPriceRefreshRequest(BaseModel):
    intent_id: str


class DealCheckRequest(BaseModel):
    intent_id: Optional[str] = None
    intent: Optional[dict] = None
    user_id: str = "demo"


class OptimizePaymentRequest(BaseModel):
    price: float
    stores_result: Optional[list[dict]] = None


class OrderConfirmRequest(BaseModel):
    order_id: str
    status: str
    pine_labs_order_id: Optional[str] = None


class AuthSignupRequest(BaseModel):
    email: str
    password: str


class AuthLoginRequest(BaseModel):
    email: str
    password: str




# ── Helpers ───────────────────────────────────────────────────────────────
TARGET_SOURCES = {"amazon", "flipkart", "myntra", "meesho"}


def _source_label(raw: str) -> Optional[str]:
    """Normalise the 'source' field from SerpAPI to our known stores."""
    lower = raw.lower()
    if "amazon" in lower:
        return "Amazon India"
    if "flipkart" in lower:
        return "Flipkart"
    if "myntra" in lower:
        return "Myntra"
    if "meesho" in lower:
        return "Meesho"
    return None


def _parse_price(raw: str) -> Optional[float]:
    """Extract numeric price from strings like '₹1,299', 'Rs. 899', '$12.99'."""
    cleaned = re.sub(r"[^\d.]", "", raw.replace(",", ""))
    try:
        return float(cleaned)
    except ValueError:
        return None


def _pine_labs_hash(payload: dict, working_key: str) -> str:
    """HMAC-SHA256 signature Pine Labs requires on every API call."""
    sorted_str = "&".join(f"{k}={v}" for k, v in sorted(payload.items()))
    return hmac.new(
        working_key.encode("utf-8"),
        sorted_str.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest().upper()


def _preferred_method_code(label: Optional[str]) -> Optional[str]:
    if not label:
        return None
    l = label.lower()
    if "upi" in l:
        return "UPI"
    if "wallet" in l or "paytm" in l:
        return "WALLET"
    if "net" in l:
        return "NETBANKING"
    if "emi" in l:
        return "CARD"
    if "card" in l or "hdfc" in l or "icici" in l:
        return "CARD"
    return None


def _hash_password(email: str, password: str) -> str:
    raw = f"{email.lower().strip()}::{password}::{settings.AUTH_SALT}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _send_deal_email(product: str, price: float, source: str, link: str = "") -> None:
    if not (settings.EMAIL_SENDER and settings.EMAIL_PASSWORD and settings.EMAIL_RECIPIENT):
        return
    subject = f"Deal Found: {product[:60]}"
    body = (
        f"Deal found!\n\n"
        f"Product: {product}\n"
        f"Price: ₹{price:,.0f}\n"
        f"Store: {source}\n"
        f"Link: {link}\n"
    )
    msg = f"From: {settings.EMAIL_SENDER}\r\nTo: {settings.EMAIL_RECIPIENT}\r\nSubject: {subject}\r\n\r\n{body}"
    with smtplib.SMTP(settings.EMAIL_SMTP_HOST, settings.EMAIL_SMTP_PORT) as server:
        server.ehlo()
        server.starttls()
        server.login(settings.EMAIL_SENDER, settings.EMAIL_PASSWORD)
        server.sendmail(settings.EMAIL_SENDER, settings.EMAIL_RECIPIENT, msg)


def _get_intent_by_id(intent_id: str, user_id: Optional[str] = None) -> Optional[dict]:
    intents = list_intents(user_id=user_id)
    for i in intents:
        if i.get("id") == intent_id:
            return i
    return None


def _insert_price_history(intent_id: str, price: float, price_str: str, source: str) -> None:
    with _db_connect() as conn:
        conn.execute(
            "INSERT INTO price_history (id, intent_id, price, price_str, source, collected_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                f"PH-{uuid.uuid4().hex[:12].upper()}",
                intent_id,
                float(price),
                price_str[:40],
                source[:100],
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()


def _plural_headers(token: str) -> dict:
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "accept": "application/json",
        "Request-ID": str(uuid.uuid4()),
        "Request-Timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    }


async def _plural_get_token() -> str:
    if settings.PINE_LABS_ACCESS_TOKEN:
        return settings.PINE_LABS_ACCESS_TOKEN
    if not settings.PINE_LABS_CLIENT_ID or not settings.PINE_LABS_CLIENT_SECRET:
        raise HTTPException(500, "PINE_LABS_CLIENT_ID/SECRET not configured")
    base = settings.PINE_LABS_API_BASE.rstrip("/")
    url = f"{base}/api/auth/v1/token"
    headers = {
        "accept": "application/json",
        "content-type": "application/json",
        "Request-ID": str(uuid.uuid4()),
        "Request-Timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    }
    body = {
        "client_id": settings.PINE_LABS_CLIENT_ID,
        "client_secret": settings.PINE_LABS_CLIENT_SECRET,
        "grant_type": "client_credentials",
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        data = resp.json()
    token = data.get("access_token") or data.get("data", {}).get("access_token")
    if not token:
        raise HTTPException(502, "Pine Labs token missing in response")
    return token


async def _gemini_recommendation(query: str, results: list[ProductResult]) -> dict:
    """
    Ask Gemini for a short recommendation among the provided results.
    Falls back to "cheapest item" if Gemini isn't configured or errors.
    """
    if not results:
        return {"mode": "no_results", "recommended": None, "why": "No results available."}

    cheapest = min(results, key=lambda r: r.price)
    if not settings.GEMINI_API_KEY:
        return {
            "mode": "no_gemini_key",
            "recommended": cheapest.model_dump(),
            "why": "Gemini not configured — recommending the lowest price.",
        }

    short = results[:8]
    items = [
        {
            "title": r.title[:140],
            "price": r.price,
            "price_str": r.price_str,
            "source": r.source,
            "rating": r.rating,
            "reviews": r.reviews,
            "link": r.link,
        }
        for r in short
    ]

    prompt = (
        "You are a shopping assistant.\n"
        "Given a user query and a list of offers, pick ONE best offer.\n"
        "Prefer the lowest price, but break ties using rating/reviews and reputable source.\n"
        "Return STRICT JSON with keys: index (0-based), why (string <= 240 chars).\n\n"
        f"Query: {query}\n"
        f"Offers: {items}\n"
    )

    url = (
        "https://generativelanguage.googleapis.com/v1beta/"
        f"models/{settings.GEMINI_MODEL}:generateContent"
    )
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 200},
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(url, headers={"x-goog-api-key": settings.GEMINI_API_KEY}, json=body)
        resp.raise_for_status()
        data = resp.json()

    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"]
    except Exception:
        text = ""

    match = re.search(r"\{.*\}", text, flags=re.DOTALL)
    if not match:
        return {
            "mode": "gemini_unparseable",
            "recommended": cheapest.model_dump(),
            "why": "Gemini response was unparseable — recommending the lowest price.",
        }

    import json

    try:
        obj = json.loads(match.group(0))
        idx = int(obj.get("index", 0))
        idx = max(0, min(idx, len(short) - 1))
        why = str(obj.get("why", "")).strip()[:240] or "Recommended based on price and offer quality."
    except Exception:
        idx = 0
        why = "Gemini response was invalid — recommending the first option."

    return {"mode": "gemini", "recommended": short[idx].model_dump(), "why": why}


# ── Routes ────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/api/search", response_model=list[ProductResult])
async def search_products(req: SearchRequest):
    """
    Call SerpAPI Google Shopping, filter to our 4 target stores,
    sort by price ascending and return the cheapest first.
    """
    if not settings.SERPAPI_KEY:
        raise HTTPException(500, "SERPAPI_KEY not configured in .env")

    params = {
        "engine": "google_shopping",
        "q": req.query,
        "api_key": settings.SERPAPI_KEY,
        "gl": "in",          # India locale
        "hl": "en",
        "num": "40",         # fetch more so we have enough after filtering
        "tbs": "vw:l",       # list view — more results
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        try:
            resp = await client.get(
                "https://serpapi.com/search",
                params=params,
            )
            resp.raise_for_status()
        except httpx.TimeoutException:
            raise HTTPException(504, "SerpAPI timed out — try again")
        except httpx.HTTPStatusError as e:
            raise HTTPException(502, f"SerpAPI error: {e.response.text[:200]}")

    data = resp.json()

    shopping_results = data.get("shopping_results", [])
    if not shopping_results:
        # Return empty list — frontend will show "no results" state
        return []

    max_results = max(1, min(int(req.max_results), 50))

    results: list[ProductResult] = []
    seen_titles: set[str] = set()

    for item in shopping_results:
        raw_source = item.get("source", "")
        label = _source_label(raw_source)
        if not label:
            continue  # skip sites not in our 4

        raw_price = item.get("price", "")
        price = _parse_price(raw_price)
        if price is None or price <= 0:
            continue

        title = item.get("title", "").strip()
        if not title:
            continue

        # Deduplicate by (title, source) to avoid repeated listings
        dedup_key = f"{title[:40]}|{label}"
        if dedup_key in seen_titles:
            continue
        seen_titles.add(dedup_key)

        link = item.get("link") or item.get("product_link") or ""

        # Parse rating / reviews
        rating = None
        reviews = None
        if item.get("rating"):
            try:
                rating = float(item["rating"])
            except (ValueError, TypeError):
                pass
        if item.get("reviews"):
            try:
                reviews = int(str(item["reviews"]).replace(",", ""))
            except (ValueError, TypeError):
                pass

        results.append(ProductResult(
            title=title,
            price=price,
            price_str=raw_price if raw_price.startswith("₹") else f"₹{price:,.0f}",
            source=label,
            link=link,
            thumbnail=item.get("thumbnail"),
            rating=rating,
            reviews=reviews,
            delivery=item.get("delivery"),
        ))

    # Sort cheapest first
    results.sort(key=lambda r: r.price)
    return results[:max_results]


@app.post("/api/agent/recommend")
async def agent_recommend(req: AgentRecommendRequest):
    """
    Agent layer: run a search, then (optionally) use Gemini to recommend the best offer.
    """
    results = await search_products(SearchRequest(query=req.query, max_results=req.max_results))
    if not results:
        return {"query": req.query, "results": [], "recommendation": None}

    try:
        rec = await _gemini_recommendation(req.query, results)
    except Exception:
        cheapest = min(results, key=lambda r: r.price)
        rec = {
            "mode": "gemini_error",
            "recommended": cheapest.model_dump(),
            "why": "Gemini call failed — recommending the lowest price.",
        }

    return {"query": req.query, "results": [r.model_dump() for r in results], "recommendation": rec}


@app.post("/api/intents/extract")
async def intents_extract(req: IntentExtractRequest):
    try:
        data = await extract_intent(req.raw_input, req.product_url)
    except Exception as e:
        raise HTTPException(500, f"Intent extraction failed: {e}")
    return data


@app.post("/api/intents/save")
async def intents_save(req: IntentSaveRequest):
    try:
        saved = save_intent(req.intent, user_id=req.user_id)
    except Exception as e:
        raise HTTPException(500, f"Intent save failed: {e}")
    return saved


@app.get("/api/intents/list")
async def intents_list(user_id: Optional[str] = None):
    return list_intents(user_id=user_id)


@app.delete("/api/intents/{intent_id}")
async def intents_delete(intent_id: str):
    delete_intent(intent_id)
    return {"ok": True}


@app.post("/api/intents/search")
async def intents_search(req: IntentSearchRequest):
    return search_intents(req.query, user_id=req.user_id, top_k=req.top_k)


@app.post("/api/intents/update")
async def intents_update(req: IntentUpdateRequest):
    update_intent(req.intent_id, req.fields)
    return {"ok": True}


@app.get("/api/intents/price-history")
async def intents_price_history(intent_id: str, days: int = 730):
    days = max(1, min(int(days), 3650))
    cutoff = datetime.now(timezone.utc).timestamp() - days * 86400
    with _db_connect() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT intent_id, price, price_str, source, collected_at "
            "FROM price_history WHERE intent_id = ? AND strftime('%s', collected_at) >= ? "
            "ORDER BY collected_at ASC",
            (intent_id, int(cutoff)),
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/intents/refresh-price")
async def intents_refresh_price(req: IntentPriceRefreshRequest):
    intent = _get_intent_by_id(req.intent_id)
    if not intent:
        raise HTTPException(404, "Intent not found")
    product_name = intent.get("product_name") or intent.get("raw_input")
    if not product_name:
        raise HTTPException(400, "Intent missing product_name")

    # Avoid multiple writes per day
    today = datetime.now(timezone.utc).date().isoformat()
    with _db_connect() as conn:
        row = conn.execute(
            "SELECT collected_at FROM price_history WHERE intent_id = ? "
            "ORDER BY collected_at DESC LIMIT 1",
            (req.intent_id,),
        ).fetchone()
    if row and str(row[0]).startswith(today):
        return {"ok": True, "message": "Already updated today"}

    results = await search_products(SearchRequest(query=product_name, max_results=20))
    if not results:
        raise HTTPException(404, "No prices found")

    best = min(results, key=lambda r: r.price)
    _insert_price_history(req.intent_id, best.price, best.price_str, best.source)
    return {"ok": True, "price": best.price, "price_str": best.price_str, "source": best.source}


@app.post("/api/deal-check")
async def deal_check(req: DealCheckRequest):
    intent = req.intent
    if not intent and req.intent_id:
        matches = [i for i in list_intents(user_id=req.user_id) if i["id"] == req.intent_id]
        if matches:
            intent = matches[0]
    if not intent:
        raise HTTPException(400, "Intent not provided")

    product_name = intent.get("product_name") or intent.get("raw_input")
    if not product_name:
        raise HTTPException(400, "Intent missing product_name")
    prev_deal_found = bool(intent.get("deal_found"))

    results = await search_products(SearchRequest(query=product_name, max_results=20))
    if not results:
        return {"deal_found": False, "current_price": None, "savings": None, "best_store": None, "product_url": None}

    best = min(results, key=lambda r: r.price)
    budget_max = intent.get("budget_max")
    try:
        budget_max_val = float(budget_max) if budget_max is not None else None
    except Exception:
        budget_max_val = None
    deal_found = budget_max_val is not None and best.price <= budget_max_val
    savings = budget_max_val - best.price if deal_found else None

    if req.intent_id:
        update_intent(req.intent_id, {"deal_found": deal_found, "status": "deal_found" if deal_found else "watching"})
        if deal_found and not prev_deal_found:
            try:
                _send_deal_email(product_name, best.price, best.source, best.link)
                update_intent(req.intent_id, {"deal_notified": True})
            except Exception:
                pass

    return {
        "deal_found": deal_found,
        "current_price": best.price,
        "savings": savings,
        "best_store": best.source,
        "product_url": best.link,
    }


@app.post("/api/optimize-payment")
async def optimize_payment_route(req: OptimizePaymentRequest):
    ranked = await optimize_payment(req.price, req.stores_result)
    return ranked


@app.post("/api/checkout")
async def checkout(req: CheckoutRequest):
    """
    Create a Pine Labs payment order and return the redirect URL.
    If sandbox creds are missing, returns a test-mode URL so the
    frontend flow is still completable during development.
    """
    order_id = f"SA-{uuid.uuid4().hex[:12].upper()}"
    try:
        amount_rupees = Decimal(str(req.price)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, TypeError, ValueError):
        raise HTTPException(400, "Invalid price")

    if amount_rupees <= 0:
        raise HTTPException(400, "Price must be positive")

    amount_paise = int(amount_rupees * 100)

    mode = (settings.PINE_LABS_MODE or "auto").strip().lower()
    if mode not in {"auto", "test", "live"}:
        raise HTTPException(500, "Invalid PINE_LABS_MODE (use auto, test, or live)")

    provider = (settings.PINE_LABS_PROVIDER or "legacy").strip().lower()
    auto_missing_legacy = provider == "legacy" and not settings.PINE_LABS_MERCHANT_ID
    auto_missing_plural = provider == "plural" and not (
        settings.PINE_LABS_ACCESS_TOKEN or (settings.PINE_LABS_CLIENT_ID and settings.PINE_LABS_CLIENT_SECRET)
    )

    # ── Test mode (forced or no creds configured) ────────────────────────
    if mode == "test" or (mode == "auto" and (auto_missing_legacy or auto_missing_plural)):
        with _db_connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO orders (id, pine_labs_order_id, status, amount, product_title, product_thumbnail, product_link, source, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    order_id,
                    f"TEST_{order_id}",
                    "test_initiated",
                    float(amount_rupees),
                    req.product_title[:200],
                    (req.product_thumbnail or "")[:500],
                    (req.product_link or "")[:1000],
                    req.source[:100],
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            conn.commit()
        return {
            "order_id": order_id,
            "pine_labs_order_id": f"TEST_{order_id}",
            "redirect_url": (
                f"{settings.FRONTEND_URL}/payment-success"
                f"?order_id={order_id}&amount={amount_rupees}"
                f"&product={urllib.parse.quote(req.product_title[:60])}"
                f"&source={urllib.parse.quote(req.source)}"
                f"&mode=test"
            ),
            "amount": float(amount_rupees),
            "status": "test_initiated",
            "message": "Test mode — Pine Labs creds not configured",
        }

    # ── Pine Labs Online (Plural) hosted checkout ────────────────────────
    if provider == "plural":
        if not settings.PINE_LABS_API_BASE.startswith(("http://", "https://")):
            raise HTTPException(500, "PINE_LABS_API_BASE must start with http:// or https://")
        try:
            token = await _plural_get_token()
        except httpx.ConnectError:
            raise HTTPException(502, "Plural auth host unreachable")

        base = settings.PINE_LABS_API_BASE.rstrip("/")
        checkout_url = f"{base}/api/checkout/v1/orders"
        headers = _plural_headers(token)
        allowed_methods = ["CARD", "UPI", "NETBANKING", "POINTS", "WALLET"]
        preferred_code = _preferred_method_code(req.preferred_payment_method)
        if preferred_code in allowed_methods:
            allowed_methods = [preferred_code] + [m for m in allowed_methods if m != preferred_code]

        payload = {
            "merchant_order_reference": order_id,
            "order_amount": {"value": amount_paise, "currency": "INR"},
            "pre_auth": False,
            "allowed_payment_methods": allowed_methods,
            "notes": "shopagent",
            "callback_url": f"{settings.FRONTEND_URL}/payment-success",
            "failure_callback_url": f"{settings.FRONTEND_URL}/payment-success?status=failed",
            "purchase_details": {
                "customer": {
                    "email_id": req.customer_email,
                    "first_name": (req.customer_name.split(" ", 1)[0] if req.customer_name else "Customer"),
                    "last_name": (req.customer_name.split(" ", 1)[1] if " " in req.customer_name else ""),
                    "customer_id": order_id,
                    "mobile_number": re.sub(r"\D", "", req.customer_phone)[-10:],
                    "country_code": "91",
                    "billing_address": {},
                    "shipping_address": {},
                }
            },
        }

        async with httpx.AsyncClient(timeout=20.0) as client:
            try:
                resp = await client.post(checkout_url, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
            except httpx.ConnectError:
                raise HTTPException(502, "Plural checkout host unreachable")
            except httpx.HTTPStatusError as e:
                raise HTTPException(502, f"Plural checkout error: {e.response.text[:300]}")
            except httpx.TimeoutException:
                raise HTTPException(504, "Plural checkout timed out")

        redirect_url = data.get("redirect_url") or data.get("data", {}).get("redirect_url")
        plural_order_id = data.get("order_id") or data.get("data", {}).get("order_id") or order_id
        if not redirect_url:
            raise HTTPException(502, "Plural checkout did not return redirect_url")

        with _db_connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO orders (id, pine_labs_order_id, status, amount, product_title, product_thumbnail, product_link, source, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    order_id,
                    plural_order_id,
                    "initiated",
                    float(amount_rupees),
                    req.product_title[:200],
                    (req.product_thumbnail or "")[:500],
                    (req.product_link or "")[:1000],
                    req.source[:100],
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            conn.commit()

        return {
            "order_id": order_id,
            "pine_labs_order_id": plural_order_id,
            "redirect_url": redirect_url,
            "amount": float(amount_rupees),
            "status": "initiated",
        }

    # ── Legacy Pine Labs sandbox call ─────────────────────────────────────
    if not settings.PINE_LABS_BASE_URL:
        raise HTTPException(500, "PINE_LABS_BASE_URL not configured")
    if not settings.PINE_LABS_BASE_URL.startswith(("http://", "https://")):
        raise HTTPException(500, "PINE_LABS_BASE_URL must start with http:// or https://")
    if not settings.PINE_LABS_WORKING_KEY:
        raise HTTPException(500, "PINE_LABS_WORKING_KEY not configured")
    if not settings.PINE_LABS_ACCESS_CODE:
        raise HTTPException(500, "PINE_LABS_ACCESS_CODE not configured")

    payload = {
        "merchant_id": settings.PINE_LABS_MERCHANT_ID,
        "merchant_access_code": settings.PINE_LABS_ACCESS_CODE,
        "merchant_txn_id": order_id,
        "amount_in_paisa": str(amount_paise),
        "currency_code": "INR",
        "payment_mode": "CREDIT_DEBIT",
        "billing_name": req.customer_name,
        "billing_email": req.customer_email,
        "billing_mobile": req.customer_phone,
        "return_url": f"{settings.FRONTEND_URL}/payment-success",
        "txn_type": "SALE",
        "product_description": req.product_title[:100],
    }
    payload["hash"] = _pine_labs_hash(payload, settings.PINE_LABS_WORKING_KEY)

    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            resp = await client.post(
                f"{settings.PINE_LABS_BASE_URL}/api/payment/initiate",
                json=payload,
            )
            resp.raise_for_status()
            pine_data = resp.json()
        except httpx.ConnectError:
            raise HTTPException(502, "Pine Labs host unreachable — check PINE_LABS_BASE_URL or use PINE_LABS_MODE=test")
        except httpx.HTTPStatusError as e:
            raise HTTPException(502, f"Pine Labs error: {e.response.text[:300]}")
        except httpx.TimeoutException:
            raise HTTPException(504, "Pine Labs gateway timed out")

    with _db_connect() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO orders (id, pine_labs_order_id, status, amount, product_title, product_thumbnail, product_link, source, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                order_id,
                pine_data.get("order_id", order_id),
                "initiated",
                float(amount_rupees),
                req.product_title[:200],
                (req.product_thumbnail or "")[:500],
                (req.product_link or "")[:1000],
                req.source[:100],
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()

    return {
        "order_id": order_id,
        "pine_labs_order_id": pine_data.get("order_id", order_id),
        "redirect_url": pine_data.get("redirect_url", ""),
        "amount": float(amount_rupees),
        "status": "initiated",
    }


@app.post("/api/payment/webhook")
async def payment_webhook(payload: dict):
    """Pine Labs posts here after payment. Verify HMAC then return 200."""
    received_hash = str(payload.pop("hash", "") or "")
    if settings.PINE_LABS_MERCHANT_ID:
        if not settings.PINE_LABS_WORKING_KEY:
            raise HTTPException(500, "Webhook signature verification not configured (PINE_LABS_WORKING_KEY missing)")
        if not received_hash:
            raise HTTPException(400, "Missing webhook signature")
        expected = _pine_labs_hash(payload, settings.PINE_LABS_WORKING_KEY)
        if not hmac.compare_digest(expected, received_hash.upper()):
            raise HTTPException(400, "Invalid webhook signature")

    txn_status = str(payload.get("txn_status") or payload.get("status") or payload.get("payment_status") or "").upper()
    order_id = payload.get("merchant_txn_id") or payload.get("merchant_order_reference") or payload.get("order_id") or "unknown"
    pine_order_id = payload.get("order_id") or payload.get("pine_labs_order_id")
    if order_id != "unknown":
        _update_order_status(order_id, txn_status or "UNKNOWN", pine_order_id)
    # In production: update your DB here
    print(f"[Webhook] order={order_id} status={txn_status}")
    return {"received": True}


@app.get("/api/orders")
async def list_orders():
    with _db_connect() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT id, pine_labs_order_id, status, amount, product_title, product_thumbnail, product_link, source, created_at "
            "FROM orders ORDER BY created_at DESC LIMIT 100"
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/auth/signup")
async def auth_signup(req: AuthSignupRequest):
    email = req.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(400, "Invalid email")
    if not req.password or len(req.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    user_id = f"U-{uuid.uuid4().hex[:10].upper()}"
    pwd_hash = _hash_password(email, req.password)
    with _db_connect() as conn:
        try:
            conn.execute(
                "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (user_id, email, pwd_hash, datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Email already exists")
    return {"ok": True, "user_id": user_id, "email": email}


@app.post("/api/auth/login")
async def auth_login(req: AuthLoginRequest):
    email = req.email.strip().lower()
    if not email or not req.password:
        raise HTTPException(400, "Email and password required")
    pwd_hash = _hash_password(email, req.password)
    with _db_connect() as conn:
        row = conn.execute(
            "SELECT id, email FROM users WHERE email = ? AND password_hash = ?",
            (email, pwd_hash),
        ).fetchone()
    if not row:
        raise HTTPException(401, "Invalid credentials")
    return {"ok": True, "user_id": row[0], "email": row[1]}


@app.post("/api/orders/confirm")
async def confirm_order(req: OrderConfirmRequest):
    status = (req.status or "").strip().upper() or "UNKNOWN"
    _update_order_status(req.order_id, status, req.pine_labs_order_id)
    return {"ok": True}
