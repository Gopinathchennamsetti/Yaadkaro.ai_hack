import json
import os
import re
from html import unescape
from typing import Optional

import httpx


INTENT_LLM_PROVIDER = os.getenv("INTENT_LLM_PROVIDER", "openai").lower()
INTENT_LLM_MODEL = os.getenv("INTENT_LLM_MODEL", "gpt-4o-mini")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


async def _scrape_basic(url: str) -> dict:
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        html = resp.text

    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, flags=re.IGNORECASE | re.DOTALL)
    title = _clean_text(unescape(title_match.group(1))) if title_match else ""

    price_match = re.search(r"(₹|Rs\.?|INR)\s?[\d,]+(\.\d{1,2})?", html, flags=re.IGNORECASE)
    price_text = _clean_text(price_match.group(0)) if price_match else ""

    return {"title": title, "price_text": price_text}


def _build_prompt(raw_input: str, scraped: Optional[dict]) -> str:
    scrape_block = ""
    if scraped:
        scrape_block = (
            f"\nScraped title: {scraped.get('title','')}\n"
            f"Scraped price: {scraped.get('price_text','')}\n"
        )
    return (
        "You are an intent extraction engine for commerce.\n"
        "Extract structured fields from the user's input.\n"
        "Return STRICT JSON with keys: product_name, category, budget_min, budget_max, "
        "brand_preferences (array of strings), urgency (low|medium|high), raw_input.\n"
        "If a field is unknown, use null (or empty array for brand_preferences).\n"
        f"User input: {raw_input}\n"
        f"{scrape_block}"
    )


async def _openai_intent(prompt: str) -> dict:
    try:
        from openai import OpenAI
    except Exception as e:
        raise RuntimeError("OpenAI SDK not installed") from e

    client = OpenAI()
    resp = client.responses.create(
        model=INTENT_LLM_MODEL,
        input=prompt,
    )
    text = getattr(resp, "output_text", None) or ""
    match = re.search(r"\{.*\}", text, flags=re.DOTALL)
    if not match:
        raise RuntimeError("LLM response did not include JSON")
    return json.loads(match.group(0))


async def _gemini_intent(prompt: str) -> dict:
    if not GEMINI_API_KEY:
        raise RuntimeError("Gemini API key not configured")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 300},
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(url, headers={"x-goog-api-key": GEMINI_API_KEY}, json=body)
        resp.raise_for_status()
        data = resp.json()
    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"]
    except Exception:
        text = ""
    match = re.search(r"\{.*\}", text, flags=re.DOTALL)
    if not match:
        raise RuntimeError("Gemini response did not include JSON")
    return json.loads(match.group(0))


def _heuristic_intent(raw_input: str) -> dict:
    budget_match = re.search(r"(?:under|below|<=?)\s*₹?\s*([\d,]+)", raw_input, flags=re.IGNORECASE)
    budget_max = int(budget_match.group(1).replace(",", "")) if budget_match else None
    return {
        "product_name": raw_input,
        "category": None,
        "budget_min": None,
        "budget_max": budget_max,
        "brand_preferences": [],
        "urgency": "medium",
        "raw_input": raw_input,
    }


async def extract_intent(raw_input: str, product_url: Optional[str] = None) -> dict:
    if not product_url and raw_input.startswith(("http://", "https://")):
        product_url = raw_input
    scraped = None
    if product_url:
        try:
            scraped = await _scrape_basic(product_url)
        except Exception:
            scraped = None

    prompt = _build_prompt(raw_input, scraped)

    try:
        if INTENT_LLM_PROVIDER == "gemini":
            data = await _gemini_intent(prompt)
        elif INTENT_LLM_PROVIDER == "openai":
            data = await _openai_intent(prompt)
        else:
            data = await _openai_intent(prompt)
    except Exception:
        if GEMINI_API_KEY:
            try:
                data = await _gemini_intent(prompt)
            except Exception:
                data = _heuristic_intent(raw_input)
        else:
            data = _heuristic_intent(raw_input)

    data["raw_input"] = raw_input
    if scraped and scraped.get("title") and not data.get("product_name"):
        data["product_name"] = scraped.get("title")
    if scraped and scraped.get("price_text") and not data.get("budget_max"):
        data["budget_max"] = None
    return data
