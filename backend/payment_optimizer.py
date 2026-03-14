import json
import os
import re


PAYMENT_LLM_PROVIDER = os.getenv("PAYMENT_LLM_PROVIDER", "openai").lower()
PAYMENT_LLM_MODEL = os.getenv("PAYMENT_LLM_MODEL", "gpt-4o-mini")


DEFAULT_OFFERS = [
    {"method": "HDFC Credit Card", "discount_percent": 10},
    {"method": "Paytm Wallet", "discount_percent": 5},
    {"method": "UPI", "discount_percent": 2},
    {"method": "ICICI No-Cost EMI", "discount_percent": 0},
]


def _rule_rank(price: float, offers: list[dict]) -> list[dict]:
    ranked = []
    for o in offers:
        pct = float(o.get("discount_percent", 0))
        savings = round(price * pct / 100.0, 2)
        effective = round(price - savings, 2)
        ranked.append(
            {
                "method": o["method"],
                "discount_percent": pct,
                "effective_price": effective,
                "savings": savings,
            }
        )
    ranked.sort(key=lambda x: x["effective_price"])
    if ranked:
        ranked[0]["recommended"] = True
    return ranked


async def _openai_rank(prompt: str) -> list[dict]:
    try:
        from openai import OpenAI
    except Exception as e:
        raise RuntimeError("OpenAI SDK not installed") from e

    client = OpenAI()
    resp = client.responses.create(
        model=PAYMENT_LLM_MODEL,
        input=prompt,
    )
    text = getattr(resp, "output_text", None) or ""
    match = re.search(r"\[.*\]", text, flags=re.DOTALL)
    if not match:
        raise RuntimeError("LLM response did not include JSON array")
    return json.loads(match.group(0))


async def optimize_payment(price: float, stores_result=None) -> list[dict]:
    offers = DEFAULT_OFFERS
    prompt = (
        "You are a payments optimization engine.\n"
        "Given a product price in INR, rank payment methods by lowest effective price.\n"
        "Return STRICT JSON array of objects: {method, discount_percent, effective_price, savings, recommended}.\n"
        f"Price: {price}\n"
        f"Offers: {offers}\n"
    )
    if PAYMENT_LLM_PROVIDER == "openai":
        try:
            return await _openai_rank(prompt)
        except Exception:
            return _rule_rank(price, offers)
    return _rule_rank(price, offers)
