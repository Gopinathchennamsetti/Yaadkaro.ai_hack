import json
import os
import uuid
from datetime import datetime, timezone
from typing import Optional

import chromadb


OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_EMBEDDING_MODEL = os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")
CHROMA_DIR = os.getenv("CHROMA_DIR", "chroma")


class _OpenAIEmbedder:
    def __init__(self):
        from openai import OpenAI
        self.client = OpenAI()

    def __call__(self, input):
        resp = self.client.embeddings.create(model=OPENAI_EMBEDDING_MODEL, input=input)
        return [d.embedding for d in resp.data]

    def name(self):
        return "openai"

    def get_config(self):
        return {"model": OPENAI_EMBEDDING_MODEL}


class _SentenceTransformerEmbedder:
    def __init__(self):
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer("all-MiniLM-L6-v2")

    def __call__(self, input):
        return self.model.encode(input).tolist()

    def name(self):
        return "sentence-transformers"

    def get_config(self):
        return {"model": "all-MiniLM-L6-v2"}


def _embedding_fn():
    if OPENAI_API_KEY:
        return _OpenAIEmbedder()
    return _SentenceTransformerEmbedder()


_client = chromadb.PersistentClient(path=CHROMA_DIR)
_collection = _client.get_or_create_collection(name="intents", embedding_function=_embedding_fn())


def _meta_value(value):
    if value is None:
        return ""
    if isinstance(value, (str, int, float, bool)):
        return value
    try:
        return float(value)
    except Exception:
        return str(value)


def save_intent(intent: dict, user_id: str = "demo") -> dict:
    intent_id = intent.get("id") or str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    metadata = {
        "user_id": _meta_value(user_id),
        "timestamp": _meta_value(now),
        "product_name": _meta_value(intent.get("product_name") or ""),
        "category": _meta_value(intent.get("category") or ""),
        "budget_min": _meta_value(intent.get("budget_min")),
        "budget_max": _meta_value(intent.get("budget_max")),
        "brand_preferences": _meta_value(json.dumps(intent.get("brand_preferences") or [])),
        "urgency": _meta_value(intent.get("urgency") or ""),
        "status": _meta_value(intent.get("status") or "watching"),
        "deal_found": _meta_value(bool(intent.get("deal_found", False))),
        "raw_input": _meta_value(intent.get("raw_input") or ""),
        "thumbnail": _meta_value(intent.get("thumbnail") or ""),
        "product_url": _meta_value(intent.get("product_url") or ""),
    }
    document = intent.get("raw_input") or intent.get("product_name") or ""
    _collection.add(ids=[intent_id], documents=[document], metadatas=[metadata])
    return {"id": intent_id, **metadata}


def list_intents(user_id: Optional[str] = None) -> list[dict]:
    where = {"user_id": user_id} if user_id else None
    result = _collection.get(where=where)
    items = []
    for i, intent_id in enumerate(result.get("ids", [])):
        meta = result["metadatas"][i]
        items.append({"id": intent_id, **meta})
    return items


def delete_intent(intent_id: str) -> None:
    _collection.delete(ids=[intent_id])


def search_intents(query: str, user_id: Optional[str] = None, top_k: int = 5) -> list[dict]:
    where = {"user_id": user_id} if user_id else None
    result = _collection.query(query_texts=[query], n_results=top_k, where=where)
    items = []
    for i, intent_id in enumerate(result.get("ids", [[]])[0]):
        meta = result["metadatas"][0][i]
        items.append({"id": intent_id, **meta})
    return items


def update_intent(intent_id: str, fields: dict) -> None:
    existing = _collection.get(ids=[intent_id])
    if not existing.get("ids"):
        return
    meta = existing["metadatas"][0]
    for k, v in fields.items():
        meta[k] = _meta_value(v)
    _collection.update(ids=[intent_id], metadatas=[meta], documents=existing.get("documents"))
