import json
import os
import re
import time
import logging
from typing import Optional, List, Dict

import httpx
import boto3
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import create_engine, Column, String, Float, Integer, DateTime, Boolean
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.sql import func


log = logging.getLogger("voice_pay")


# ─────────────────────────────────────────────────────────────
# Config
# ─────────────────────────────────────────────────────────────
VOICE_LLM_PROVIDER = os.getenv("VOICE_LLM_PROVIDER", "openai").lower()
VOICE_LLM_MODEL = os.getenv("VOICE_LLM_MODEL", "gpt-4o-mini")
VOICE_BEDROCK_MODEL_ID = os.getenv("VOICE_BEDROCK_MODEL_ID", "anthropic.claude-3-haiku-20240307-v1:0")
AWS_REGION = os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "us-east-1"))
AWS_ACCESS_KEY_ID = os.getenv("AWS_ACCESS_KEY_ID", "")
AWS_SECRET_ACCESS_KEY = os.getenv("AWS_SECRET_ACCESS_KEY", "")
AWS_SESSION_TOKEN = os.getenv("AWS_SESSION_TOKEN", "")

PINE_LABS_API_BASE = os.getenv("PINE_LABS_API_BASE", "https://pluraluat.v2.pinepg.in")
PINE_LABS_CLIENT_ID = os.getenv("PINE_LABS_CLIENT_ID", "")
PINE_LABS_CLIENT_SECRET = os.getenv("PINE_LABS_CLIENT_SECRET", "")
PINE_LABS_ACCESS_TOKEN = os.getenv("PINE_LABS_ACCESS_TOKEN", "")

VOICE_RETURN_URL = os.getenv("VOICE_RETURN_URL", "http://localhost:5174/payment-success")
VOICE_FAILURE_URL = os.getenv("VOICE_FAILURE_URL", "http://localhost:5174/payment-success?status=failed")

bedrock_client = boto3.client(
    "bedrock-runtime",
    region_name=AWS_REGION,
    aws_access_key_id=AWS_ACCESS_KEY_ID or None,
    aws_secret_access_key=AWS_SECRET_ACCESS_KEY or None,
    aws_session_token=AWS_SESSION_TOKEN or None,
)


# ─────────────────────────────────────────────────────────────
# Database
# ─────────────────────────────────────────────────────────────
DATABASE_URL = os.getenv("VOICE_DATABASE_URL", "sqlite:///./voice_pay.db")
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
Base = declarative_base()


class SavedCard(Base):
    __tablename__ = "saved_cards"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(String, index=True)
    card_alias = Column(String)
    last4 = Column(String(64))
    card_type = Column(String)
    network = Column(String)
    token = Column(String)
    is_default = Column(Boolean, default=False)
    cashback_pct = Column(Float, default=0.0)
    cashback_flat = Column(Float, default=0.0)
    coupon_code = Column(String, nullable=True)


class VoiceOrder(Base):
    __tablename__ = "voice_orders"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(String, unique=True, index=True)
    merchant_order_reference = Column(String, unique=True, index=True)
    customer_id = Column(String)
    customer_name = Column(String)
    amount_paise = Column(Integer)
    card_id = Column(Integer)
    coupon = Column(String, nullable=True)
    order_status = Column(String, default="CREATED")
    payment_status = Column(String, default="")
    pine_payment_id = Column(String, nullable=True)
    redirect_url = Column(String, nullable=True)
    token = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, onupdate=func.now())


Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ─────────────────────────────────────────────────────────────
# Pine Labs token cache (Plural)
# ─────────────────────────────────────────────────────────────
_token_cache: Dict[str, Optional[object]] = {"token": None, "expires_at": 0.0}


async def _plural_token() -> str:
    if PINE_LABS_ACCESS_TOKEN:
        return PINE_LABS_ACCESS_TOKEN
    now = time.time()
    token = _token_cache.get("token")
    if token and now < float(_token_cache.get("expires_at") or 0) - 60:
        return str(token)
    if not PINE_LABS_CLIENT_ID or not PINE_LABS_CLIENT_SECRET:
        raise HTTPException(500, "PINE_LABS_CLIENT_ID/SECRET not configured")
    base = PINE_LABS_API_BASE.rstrip("/")
    url = f"{base}/api/auth/v1/token"
    body = {
        "client_id": PINE_LABS_CLIENT_ID,
        "client_secret": PINE_LABS_CLIENT_SECRET,
        "grant_type": "client_credentials",
    }
    headers = {
        "accept": "application/json",
        "content-type": "application/json",
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        data = resp.json()
    token = data.get("access_token") or data.get("data", {}).get("access_token")
    if not token:
        raise HTTPException(502, "Plural token missing in response")
    _token_cache["token"] = token
    _token_cache["expires_at"] = now + float(data.get("expires_in", 3600))
    return token


# ─────────────────────────────────────────────────────────────
# Schemas
# ─────────────────────────────────────────────────────────────
class CardOut(BaseModel):
    id: int
    card_alias: str
    last4: str
    card_type: str
    network: str
    is_default: bool
    cashback_pct: float
    cashback_flat: float
    coupon_code: Optional[str]
    saving_label: str

    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    message: str
    history: List[dict] = Field(default_factory=list)
    customer_id: str = "demo_customer"
    selected_card_id: Optional[int] = None


class ChatResponse(BaseModel):
    reply: str
    action: Optional[dict] = None
    cancelled: bool = False


class CreateOrderRequest(BaseModel):
    customer_id: str
    customer_name: str
    customer_email: str = "customer@example.com"
    customer_mobile: str = "9999999999"
    card_id: int
    product: str
    amount_inr: float
    coupon: Optional[str] = None
    final_amount_inr: Optional[float] = None


class OrderStatusResponse(BaseModel):
    order_id: str
    merchant_order_reference: str
    order_status: str
    payment_status: str
    amount_inr: float
    pine_payment_id: Optional[str]
    is_terminal: bool
    voice_message: str


# ─────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────
def saving_label(card: SavedCard) -> str:
    parts = []
    if card.cashback_pct:
        parts.append(f"{card.cashback_pct:.0f}% cashback")
    if card.cashback_flat:
        parts.append(f"₹{card.cashback_flat:.0f} flat off")
    if card.coupon_code:
        parts.append(f"coupon {card.coupon_code}")
    return " · ".join(parts) if parts else "No offers"


def best_card(cards: List[SavedCard], amount_inr: float) -> SavedCard:
    def saving(c: SavedCard):
        return amount_inr * c.cashback_pct / 100 + c.cashback_flat
    return max(cards, key=saving)


def build_system_prompt(cards: List[SavedCard]) -> str:
    card_lines = "\n".join(
        f"  card_id={c.id}: {c.card_alias} ({'••' + c.last4 if c.card_type != 'UPI' else c.last4}) "
        f"— {saving_label(c)}"
        for c in cards
    )
    return (
        "You are YaadKaro Voice Pay, a voice-first AI payment agent embedded on a website.\n\n"
        "CUSTOMER'S SAVED CARDS (from database):\n"
        f"{card_lines}\n\n"
        "YOUR CONVERSATION FLOW:\n"
        "1. Understand what the user wants to pay for and the amount.\n"
        "2. Recommend the best card (highest saving) and confirm with the user.\n"
        "3. Ask: \"What is your name?\" — needed for identity verification.\n"
        "4. Once you have BOTH the product/amount AND the customer's name, emit exactly one [PAY] block.\n"
        "5. Keep every reply under 2 sentences — this is voice UI.\n\n"
        "WHEN READY TO PAY emit this JSON block (no extra text around it):\n"
        "[PAY]{\"product\":\"...\",\"amount_inr\":0.0,\"card_id\":0,\"customer_name\":\"...\","
        "\"coupon\":null,\"final_amount_inr\":0.0}[/PAY]\n\n"
        "Rules:\n"
        "- Do NOT emit [PAY] until you have the customer name.\n"
        "- final_amount_inr = amount_inr minus any applicable discount from the chosen card.\n"
        "- Use the exact integer card_id from the list above.\n"
        "- If the user says \"cancel\" or \"stop\", respond with [CANCEL] and acknowledge politely.\n"
        "- Never ask for card numbers, CVV, or OTP — we use saved tokenised cards.\n"
        "- Speak naturally; be concise."
    )


async def _openai_chat(system_prompt: str, messages: List[dict]) -> str:
    try:
        from openai import OpenAI
    except Exception as e:
        raise RuntimeError("OpenAI SDK not installed") from e
    client = OpenAI()
    input_messages = [{"role": "system", "content": system_prompt}] + messages
    resp = client.responses.create(model=VOICE_LLM_MODEL, input=input_messages)
    return getattr(resp, "output_text", "") or ""


async def _bedrock_chat(system_prompt: str, messages: List[dict]) -> str:
    payload = {
        "messages": messages,
        "max_tokens": 300,
        "system": system_prompt,
        "anthropic_version": "bedrock-2023-05-31",
    }
    response = bedrock_client.invoke_model(
        modelId=VOICE_BEDROCK_MODEL_ID,
        body=json.dumps(payload),
        contentType="application/json",
        accept="application/json",
    )
    response_body = json.loads(response["body"].read())
    return response_body["content"][0]["text"]


def _heuristic_reply(user_text: str, cards: List[SavedCard]) -> str:
    if re.search(r"\b(cancel|stop)\b", user_text, flags=re.IGNORECASE):
        return "[CANCEL] Okay, cancelled."
    best = best_card(cards, 1000) if cards else None
    card_line = f"I recommend {best.card_alias}." if best else "I can recommend a card."
    return f"{card_line} What is your name?"


router = APIRouter(prefix="/api/voice", tags=["voice"])


@router.get("/cards", response_model=List[CardOut])
def get_cards(customer_id: str = "demo_customer", db: Session = Depends(get_db)):
    cards = db.query(SavedCard).filter(SavedCard.customer_id == customer_id).all()
    if not cards:
        demo = [
            SavedCard(customer_id="demo_customer", card_alias="HDFC Regalia", last4="4521", card_type="CREDIT_CARD",
                      network="VISA", token="tok_hdfc", is_default=True, cashback_pct=5.0, cashback_flat=0),
            SavedCard(customer_id="demo_customer", card_alias="ICICI Coral MasterCard", last4="7832",
                      card_type="CREDIT_CARD", network="MASTERCARD", token="tok_icici", is_default=False,
                      cashback_pct=0.0, cashback_flat=500, coupon_code="INDIGOICI"),
            SavedCard(customer_id="demo_customer", card_alias="PhonePe UPI", last4="gopinath@okaxis",
                      card_type="UPI", network="UPI", token="tok_upi", is_default=False, cashback_pct=0.0,
                      cashback_flat=50),
            SavedCard(customer_id="demo_customer", card_alias="Amex Platinum", last4="1234",
                      card_type="CREDIT_CARD", network="AMEX", token="tok_amex", is_default=False,
                      cashback_pct=0.0, cashback_flat=0),
        ]
        db.add_all(demo)
        db.commit()
        for d in demo:
            db.refresh(d)
        cards = demo

    return [
        CardOut(
            id=c.id,
            card_alias=c.card_alias,
            last4=c.last4,
            card_type=c.card_type,
            network=c.network,
            is_default=c.is_default,
            cashback_pct=c.cashback_pct,
            cashback_flat=c.cashback_flat,
            coupon_code=c.coupon_code,
            saving_label=saving_label(c),
        )
        for c in cards
    ]


@router.post("/chat", response_model=ChatResponse)
async def voice_chat(req: ChatRequest, db: Session = Depends(get_db)):
    cards = db.query(SavedCard).filter(SavedCard.customer_id == req.customer_id).all()
    messages = list(req.history or [])
    ctx = req.message
    if req.selected_card_id:
        card = db.query(SavedCard).filter(SavedCard.id == req.selected_card_id).first()
        if card:
            ctx = f"[User selected: {card.card_alias} ••{card.last4}]\n{req.message}"
    messages.append({"role": "user", "content": ctx})

    try:
        if VOICE_LLM_PROVIDER == "bedrock":
            raw = await _bedrock_chat(build_system_prompt(cards), messages)
        elif VOICE_LLM_PROVIDER == "openai":
            raw = await _openai_chat(build_system_prompt(cards), messages)
        else:
            raw = _heuristic_reply(req.message, cards)
    except Exception as e:
        log.error("Voice LLM error: %s", e)
        raw = _heuristic_reply(req.message, cards)

    action = None
    cancelled = False

    if "[CANCEL]" in raw:
        cancelled = True

    pay_match = re.search(r"\[PAY\](.*?)\[/PAY\]", raw, re.DOTALL)
    if pay_match:
        try:
            action = json.loads(pay_match.group(1).strip())
        except json.JSONDecodeError:
            action = None

    clean = re.sub(r"\[PAY\].*?\[/PAY\]", "", raw, flags=re.DOTALL)
    clean = clean.replace("[CANCEL]", "").strip()
    if not clean:
        clean = "Okay."

    return ChatResponse(reply=clean, action=action, cancelled=cancelled)


@router.post("/create-order")
async def create_order(req: CreateOrderRequest, db: Session = Depends(get_db)):
    card = db.query(SavedCard).filter(
        SavedCard.id == req.card_id,
        SavedCard.customer_id == req.customer_id,
    ).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found for this customer")

    final_inr = req.final_amount_inr or req.amount_inr
    amount_paise = int(round(final_inr * 100))
    merchant_ref = f"YK-{int(time.time())}-{req.customer_id[:6].upper()}"

    is_demo = False
    redirect_url = None
    token = None
    order_id = f"VOICE_{merchant_ref}"

    if PINE_LABS_CLIENT_ID or PINE_LABS_ACCESS_TOKEN:
        try:
            token = await _plural_token()
            base = PINE_LABS_API_BASE.rstrip("/")
            checkout_url = f"{base}/api/checkout/v1/orders"
            payload = {
                "merchant_order_reference": merchant_ref,
                "order_amount": {"value": amount_paise, "currency": "INR"},
                "pre_auth": False,
                "allowed_payment_methods": ["CARD", "UPI", "NETBANKING", "POINTS", "WALLET"],
                "notes": "voice-pay",
                "callback_url": VOICE_RETURN_URL,
                "failure_callback_url": VOICE_FAILURE_URL,
                "purchase_details": {
                    "customer": {
                        "email_id": req.customer_email,
                        "first_name": (req.customer_name.split(" ", 1)[0] if req.customer_name else "Customer"),
                        "last_name": (req.customer_name.split(" ", 1)[1] if " " in req.customer_name else ""),
                        "customer_id": merchant_ref,
                        "mobile_number": re.sub(r"\\D", "", req.customer_mobile)[-10:],
                        "country_code": "91",
                        "billing_address": {},
                        "shipping_address": {},
                    }
                },
            }
            headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(checkout_url, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
            redirect_url = data.get("redirect_url") or data.get("data", {}).get("redirect_url")
            order_id = data.get("order_id") or data.get("data", {}).get("order_id") or order_id
        except Exception as e:
            log.warning("Plural checkout failed, demo mode: %s", e)
            is_demo = True
    else:
        is_demo = True

    if is_demo:
        redirect_url = f"{VOICE_RETURN_URL}?order_id={order_id}&amount={final_inr}&product={req.product}"

    db_order = VoiceOrder(
        order_id=order_id,
        merchant_order_reference=merchant_ref,
        customer_id=req.customer_id,
        customer_name=req.customer_name,
        amount_paise=amount_paise,
        card_id=req.card_id,
        coupon=req.coupon,
        order_status="CREATED",
        payment_status="",
        redirect_url=redirect_url,
        token=token,
    )
    db.add(db_order)
    db.commit()
    db.refresh(db_order)

    return {
        "success": True,
        "order_id": order_id,
        "merchant_order_reference": merchant_ref,
        "redirect_url": redirect_url,
        "order_status": "CREATED",
        "amount_inr": final_inr,
        "amount_paise": amount_paise,
        "card_used": card.card_alias,
        "coupon": req.coupon,
        "customer_name": req.customer_name,
        "is_demo": is_demo,
    }


@router.get("/order-status/{order_id}", response_model=OrderStatusResponse)
async def order_status(order_id: str, db: Session = Depends(get_db)):
    local = db.query(VoiceOrder).filter(VoiceOrder.order_id == order_id).first()
    if not local:
        raise HTTPException(status_code=404, detail="Order not found")

    amount_inr_val = local.amount_paise / 100
    order_status_val = local.order_status or "CREATED"
    payment_status_val = local.payment_status or ""
    pine_payment_id = local.pine_payment_id

    TERMINAL = {"PROCESSED", "FAILED", "CANCELLED"}
    is_terminal = order_status_val in TERMINAL or payment_status_val in TERMINAL

    if order_status_val == "PROCESSED" or payment_status_val == "PROCESSED":
        voice_msg = (
            f"Payment of ₹{amount_inr_val:,.0f} was successful! "
            f"Your order reference is {local.merchant_order_reference}. Thank you!"
        )
    elif order_status_val == "FAILED" or payment_status_val == "FAILED":
        voice_msg = "Payment failed. Would you like to try a different card?"
    elif order_status_val == "CANCELLED":
        voice_msg = "This order was cancelled."
    elif order_status_val == "PENDING" or payment_status_val == "PENDING":
        voice_msg = "Payment is being processed. Please wait a moment."
    else:
        voice_msg = (
            "Order created. Waiting for payment confirmation. "
            f"Reference: {local.merchant_order_reference}."
        )

    return OrderStatusResponse(
        order_id=order_id,
        merchant_order_reference=local.merchant_order_reference,
        order_status=order_status_val,
        payment_status=payment_status_val,
        amount_inr=round(amount_inr_val, 2),
        pine_payment_id=pine_payment_id,
        is_terminal=is_terminal,
        voice_message=voice_msg,
    )


@router.get("/order-status/by-ref/{merchant_ref}", response_model=OrderStatusResponse)
async def order_status_by_ref(merchant_ref: str, db: Session = Depends(get_db)):
    local = db.query(VoiceOrder).filter(
        VoiceOrder.merchant_order_reference == merchant_ref
    ).first()
    if not local:
        raise HTTPException(status_code=404, detail="Order not found")
    return await order_status(local.order_id, db)
