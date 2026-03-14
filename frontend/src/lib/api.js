import axios from "axios";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export async function searchProducts(query, maxResults = 20) {
  const resp = await axios.post(`${API_BASE}/api/search`, {
    query,
    max_results: maxResults,
  });
  return resp.data;
}

export async function extractIntent(raw_input, product_url) {
  const resp = await axios.post(`${API_BASE}/api/intents/extract`, {
    raw_input,
    product_url,
  });
  return resp.data;
}

export async function saveIntent(intent, user_id = "demo") {
  const resp = await axios.post(`${API_BASE}/api/intents/save`, { intent, user_id });
  return resp.data;
}

export async function listIntents(user_id = "demo") {
  const resp = await axios.get(`${API_BASE}/api/intents/list`, { params: { user_id } });
  return resp.data;
}

export async function searchIntents(query, user_id = "demo", top_k = 5) {
  const resp = await axios.post(`${API_BASE}/api/intents/search`, { query, user_id, top_k });
  return resp.data;
}

export async function updateIntent(intent_id, fields) {
  const resp = await axios.post(`${API_BASE}/api/intents/update`, { intent_id, fields });
  return resp.data;
}

export async function refreshIntentPrice(intent_id) {
  const resp = await axios.post(`${API_BASE}/api/intents/refresh-price`, { intent_id });
  return resp.data;
}

export async function getIntentPriceHistory(intent_id, days = 730) {
  const resp = await axios.get(`${API_BASE}/api/intents/price-history`, { params: { intent_id, days } });
  return resp.data;
}

export async function dealCheck(intent_id, user_id = "demo") {
  const resp = await axios.post(`${API_BASE}/api/deal-check`, { intent_id, user_id });
  return resp.data;
}

export async function optimizePayment(price, stores_result) {
  const resp = await axios.post(`${API_BASE}/api/optimize-payment`, { price, stores_result });
  return resp.data;
}

export async function createCheckout(payload) {
  const resp = await axios.post(`${API_BASE}/api/checkout`, payload);
  return resp.data;
}

export async function listOrders() {
  const resp = await axios.get(`${API_BASE}/api/orders`);
  return resp.data;
}

export async function confirmOrder(payload) {
  const resp = await axios.post(`${API_BASE}/api/orders/confirm`, payload);
  return resp.data;
}

export async function authSignup(payload) {
  const resp = await axios.post(`${API_BASE}/api/auth/signup`, payload);
  return resp.data;
}

export async function authLogin(payload) {
  const resp = await axios.post(`${API_BASE}/api/auth/login`, payload);
  return resp.data;
}

export async function voiceGetCards(customer_id = "demo_customer") {
  const resp = await axios.get(`${API_BASE}/api/voice/cards`, { params: { customer_id } });
  return resp.data;
}

export async function voiceChat(payload) {
  const resp = await axios.post(`${API_BASE}/api/voice/chat`, payload);
  return resp.data;
}

export async function voiceCreateOrder(payload) {
  const resp = await axios.post(`${API_BASE}/api/voice/create-order`, payload);
  return resp.data;
}

export async function voiceOrderStatus(order_id) {
  const resp = await axios.get(`${API_BASE}/api/voice/order-status/${order_id}`);
  return resp.data;
}
