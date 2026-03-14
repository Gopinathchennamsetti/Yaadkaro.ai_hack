import React, { useState, useCallback, useEffect } from "react";
import { BrowserRouter, Routes, Route, useNavigate, useLocation, Navigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search, ShoppingCart, Star, ExternalLink, Zap,
  ChevronDown, ChevronUp, ArrowLeft, CheckCircle2,
  Loader2, Package, AlertCircle, TrendingDown,
  CreditCard, Shield, ArrowRight, RefreshCw,
} from "lucide-react";
import {
  searchProducts,
  createCheckout,
  listOrders,
  confirmOrder,
  extractIntent,
  saveIntent,
  listIntents,
  optimizePayment,
  dealCheck,
  voiceGetCards,
  voiceChat,
  voiceCreateOrder,
  voiceOrderStatus,
  authSignup,
  authLogin,
  updateIntent,
  refreshIntentPrice,
  getIntentPriceHistory,
} from "./lib/api.js";

// ── Design tokens ─────────────────────────────────────────────────────────
const S = {
  bg0:    "#FAF6F0",
  bg1:    "#F5EFE6",
  bg2:    "#FFF8F2",
  bg3:    "#FFFFFF",
  border: "#E7DCD2",
  text:   "#2E2A27",
  muted:  "#7C6F66",
  faint:  "rgba(46,42,39,0.35)",
  brand:  "#E8673A",
  brandD: "#D85B31",
  green:  "#2F8F5B",
  amber:  "#D79A4E",
  red:    "#C94A3D",
};

// ── Store logo colours per source ─────────────────────────────────────────
const SOURCE_META = {
  "Amazon India": { color: "#FF9900", bg: "rgba(255,153,0,0.12)", short: "AMZ" },
  "Flipkart":     { color: "#2874f0", bg: "rgba(40,116,240,0.12)", short: "FK"  },
  "Myntra":       { color: "#ff3f6c", bg: "rgba(255,63,108,0.12)", short: "MYN" },
  "Meesho":       { color: "#9c27b0", bg: "rgba(156,33,176,0.12)", short: "MSH" },
};

// ── Shared CSS-in-JS helpers ───────────────────────────────────────────────
const card = {
  background: S.bg3,
  border: `1px solid ${S.border}`,
  borderRadius: 12,
  boxShadow: "0 10px 26px rgba(76,56,40,0.08)",
};

const inputStyle = {
  width: "100%",
  background: S.bg3,
  border: `1px solid ${S.border}`,
  borderRadius: 12,
  padding: "14px 18px",
  color: S.text,
  fontSize: 15,
  outline: "none",
  transition: "border-color 0.2s",
  fontFamily: "inherit",
};

const btnPrimary = {
  background: S.brand,
  color: "#fff",
  border: "none",
  borderRadius: 12,
  padding: "14px 28px",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 8,
  transition: "background 0.2s, transform 0.1s",
  fontFamily: "inherit",
};

function cacheCheckoutProduct(product) {
  try {
    sessionStorage.setItem("checkout_product", JSON.stringify(product));
  } catch {}
}

function readCheckoutProduct() {
  try {
    const raw = sessionStorage.getItem("checkout_product");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ── Source badge ───────────────────────────────────────────────────────────
function SourceBadge({ source }) {
  const meta = SOURCE_META[source] ?? { color: S.muted, bg: S.bg3, short: "?" };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      background: "transparent", color: meta.color,
      border: `1px solid ${meta.color}55`,
      borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 600,
    }}>
      {source}
    </span>
  );
}

// ── Star rating ────────────────────────────────────────────────────────────
function Stars({ rating, reviews }) {
  if (!rating) return null;
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: S.amber }}>
      <Star size={12} fill={S.amber} />
      <span>{rating.toFixed(1)}</span>
      {reviews && <span style={{ color: S.muted }}>({reviews.toLocaleString()})</span>}
    </span>
  );
}

// ── Top bar / shell ──────────────────────────────────────────────────────
function StatusChip({ label, status, tone }) {
  const toneColor = tone === "purple" ? "#9A6B53" : tone === "yellow" ? S.amber : S.brand;
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 8,
      padding: "6px 10px", borderRadius: 999,
      background: S.bg3, border: `1px solid ${S.border}`,
      color: S.text, fontSize: 12,
    }}>
      <span style={{ width: 8, height: 8, borderRadius: 999, background: toneColor }} />
      <span style={{ color: S.muted }}>{label}</span>
      <span style={{ color: toneColor, fontWeight: 600 }}>{status}</span>
    </div>
  );
}

function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  if (location.pathname === "/auth") return null;
  const navItems = [
    { label: "Dashboard", path: "/" },
    { label: "Shop Agent", path: "/search" },
    { label: "Watchlist", path: "/watchlist" },
    { label: "Checkout", path: "/checkout" },
    { label: "Insights", path: "/insights" },
  ];
  return (
    <div style={{
      position: "sticky", top: 0, zIndex: 40,
      background: "rgba(250,246,240,0.88)",
      backdropFilter: "blur(12px)",
      borderBottom: `1px solid ${S.border}`,
    }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <img src="/logo.svg" alt="YaadKaro AI" style={{ width: 34, height: 34, borderRadius: 10 }} />
          <div>
            <div style={{ fontWeight: 700, letterSpacing: 0.2 }}>YaadKaro AI</div>
            <div style={{ fontSize: 11, color: S.muted }}>Intent-Aware Autonomous Commerce Agent</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {navItems.map((n) => {
            const active = location.pathname === n.path || (n.path === "/search" && location.pathname === "/results");
            return (
              <button
                key={n.path}
                onClick={() => navigate(n.path)}
                style={{
                  background: active ? S.brand : S.bg3,
                  border: `1px solid ${active ? S.brand : S.border}`,
                  color: active ? "#fff" : S.muted,
                  padding: "6px 14px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                }}
              >
                {n.label}
              </button>
            );
          })}
        </div>
        <div>
          <button
            onClick={() => navigate("/logout")}
            style={{
              background: "transparent",
              border: `1px solid ${S.border}`,
              color: S.muted,
              padding: "6px 12px",
              borderRadius: 999,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

function PageShell({ children }) {
  return (
    <div style={{ minHeight: "100vh", background: S.bg0, color: S.text }}>
      <div style={{
        position: "fixed", inset: 0,
        background: "radial-gradient(900px 520px at 10% 5%, rgba(232,103,58,0.08), transparent 60%), radial-gradient(800px 520px at 85% 10%, rgba(215,154,78,0.10), transparent 60%), repeating-linear-gradient(45deg, rgba(0,0,0,0.018), rgba(0,0,0,0.018) 1px, transparent 1px, transparent 6px)",
        pointerEvents: "none",
      }} />
      <TopBar />
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 20px 60px" }}>
        {children}
      </div>
    </div>
  );
}

function isAuthed() {
  try {
    return localStorage.getItem("auth_user") === "1";
  } catch {
    return false;
  }
}

function RequireAuth({ children }) {
  const location = useLocation();
  if (!isAuthed() && location.pathname !== "/auth") {
    return <Navigate to="/auth" replace />;
  }
  return children;
}

// ── Deal alert banner ─────────────────────────────────────────────────────
function DealAlertBanner() {
  const navigate = useNavigate();
  const [deals, setDeals] = useState([]);
  const location = useLocation();

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const data = await listIntents("demo");
        if (!mounted) return;
        setDeals((data || []).filter((i) => i.deal_found));
      } catch {
        if (mounted) setDeals([]);
      }
    };
    load();
    const id = setInterval(load, 30000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  if (location.pathname === "/auth") return null;
  if (!deals.length) return null;
  const first = deals[0];
  return (
    <div style={{
      background: "rgba(34,211,158,0.12)",
      borderBottom: `1px solid ${S.green}40`,
      color: S.green,
      padding: "10px 16px",
      fontSize: 13,
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    }}>
      <span>
        Deal found: <strong>{first.product_name || first.raw_input}</strong>
      </span>
      <button
        onClick={() => navigate("/watchlist")}
        style={{ ...btnPrimary, padding: "6px 12px", fontSize: 12, background: S.green, color: S.bg0 }}
      >
        View Watchlist
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Dashboard
// ─────────────────────────────────────────────────────────────────────────
function DashboardPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [intents, setIntents] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState("active");
  const [dealMap, setDealMap] = useState({});
  const [loadingDeals, setLoadingDeals] = useState({});
  const [payOptions, setPayOptions] = useState([]);
  const [payLoading, setPayLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [i, o] = await Promise.all([listIntents("demo"), listOrders()]);
      setIntents(i || []);
      setOrders(o || []);
    } catch {
      setIntents([]);
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);


  const active = intents.filter((i) => !i.deal_found);
  const deals = intents.filter((i) => i.deal_found);
  const history = orders;

  const totalSaved = deals.reduce((sum, i) => {
    const deal = dealMap[i.id];
    const budget = Number(i.budget_max || 0);
    const price = Number(deal?.current_price || 0);
    if (budget && price && price <= budget) return sum + (budget - price);
    return sum;
  }, 0);

  const stats = {
    watching: active.length,
    deals: deals.length,
    purchases: orders.length,
    saved: totalSaved,
  };


  const doWatch = async () => {
    if (!query.trim()) return;
    const intent = await extractIntent(query.trim());
    await saveIntent(intent, "demo");
    setQuery("");
    refresh();
  };

  const doSearch = () => {
    if (!query.trim()) return;
    navigate("/search", { state: { q: query.trim() } });
  };


  const checkDeal = async (intentId) => {
    setLoadingDeals((m) => ({ ...m, [intentId]: true }));
    try {
      const res = await dealCheck(intentId, "demo");
      setDealMap((m) => ({ ...m, [intentId]: res }));
      refresh();
    } finally {
      setLoadingDeals((m) => ({ ...m, [intentId]: false }));
    }
  };

  const buyFromDeal = (intent, deal) => {
    if (!deal || !deal.current_price) return;
    const product = {
      title: intent.product_name || intent.raw_input,
      price: Number(deal.current_price),
      price_str: `₹${Number(deal.current_price).toLocaleString()}`,
      source: deal.best_store || "Store",
      link: deal.product_url || "",
    };
    cacheCheckoutProduct(product);
    navigate("/checkout", { state: { product } });
  };

  const featuredIntent = deals[0] || active[0];
  const featuredDeal = featuredIntent ? dealMap[featuredIntent.id] : null;

  useEffect(() => {
    if (featuredIntent && !featuredDeal && !loadingDeals[featuredIntent.id]) {
      checkDeal(featuredIntent.id);
    }
  }, [featuredIntent?.id]);

  useEffect(() => {
    if (deals.length && !dealMap[deals[0].id]) {
      checkDeal(deals[0].id);
    }
  }, [deals.length]);

  useEffect(() => {
    const price = featuredDeal?.current_price || featuredIntent?.budget_max;
    if (!price || !Number.isFinite(Number(price))) {
      setPayOptions([]);
      return;
    }
    let mounted = true;
    setPayLoading(true);
    optimizePayment(Number(price))
      .then((opts) => { if (mounted) setPayOptions(opts || []); })
      .catch(() => { if (mounted) setPayOptions([]); })
      .finally(() => { if (mounted) setPayLoading(false); });
    return () => { mounted = false; };
  }, [featuredDeal?.current_price, featuredIntent?.budget_max]);


  return (
    <PageShell>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
          {[
            { label: "Total Savings", value: `₹${stats.saved.toLocaleString()}`, hint: deals.length ? "live" : "—" },
            { label: "Active Intents", value: stats.watching, hint: active.length ? "tracking" : "—" },
            { label: "Deals Found", value: stats.deals, hint: stats.deals ? "ready" : "—" },
            { label: "Purchases", value: stats.purchases, hint: history.length ? "this month" : "—" },
          ].map((s) => (
            <div key={s.label} style={{ ...card, padding: 16 }}>
              <div style={{ fontSize: 12, color: S.muted }}>{s.label}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{s.value}</div>
                <div style={{ fontSize: 11, color: S.faint }}>{s.hint}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>Add Purchase Intent</div>
          <div style={{ display: "flex", gap: 10 }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Paste a URL, product link, or describe what you want…"
              style={{ ...inputStyle, background: S.bg3 }}
            />
            <button onClick={doWatch} style={{ ...btnPrimary, padding: "12px 18px" }}>
              Analyze →
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {["Sony WH‑1000XM5 under 25000", "MacBook Air M3 16GB", "Nike Air Max 270"].map((ex) => (
              <button key={ex} onClick={() => setQuery(ex)} style={{ background: S.bg2, border: `1px solid ${S.border}`, borderRadius: 999, padding: "6px 10px", fontSize: 12, color: S.muted }}>
                {ex}
              </button>
            ))}
          </div>
        </div>


        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
          <div style={{ ...card, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontWeight: 600 }}>Deal Radar</div>
              <div style={{ fontSize: 11, color: S.muted }}>{active.length} active</div>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              {active.map((i) => {
                const deal = dealMap[i.id];
                return (
                  <div key={i.id} style={{ background: S.bg3, border: `1px solid ${S.border}`, borderRadius: 12, padding: 12, display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 10, alignItems: "center" }}>
                    {i.thumbnail && (
                      <div style={{
                        width: 44, height: 44, borderRadius: 10, overflow: "hidden",
                        background: S.bg2, border: `1px solid ${S.border}`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <img src={i.thumbnail} alt={i.product_name || "Product"} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{i.product_name || i.raw_input}</div>
                      <div style={{ fontSize: 12, color: S.muted }}>
                        {i.category || "Category"} · Target {i.budget_max ? `₹${Number(i.budget_max).toLocaleString()}` : "—"}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontWeight: 700, color: deal?.current_price ? S.green : S.text }}>
                        {deal?.current_price ? `₹${Number(deal.current_price).toLocaleString()}` : "—"}
                      </div>
                      <button onClick={() => checkDeal(i.id)} style={{ marginTop: 6, background: S.bg2, border: `1px solid ${S.border}`, color: S.muted, borderRadius: 8, padding: "4px 8px", fontSize: 11 }}>
                        {loadingDeals[i.id] ? "Checking…" : "Check"}
                      </button>
                    </div>
                  </div>
                );
              })}
              {active.length === 0 && <div style={{ color: S.muted, fontSize: 12 }}>No active intents.</div>}
            </div>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ ...card, padding: 16 }}>
              <div style={{ fontWeight: 600, marginBottom: 10 }}>Active Intents</div>
              <div style={{ display: "grid", gap: 10 }}>
              {intents.slice(0, 4).map((i) => (
                <div key={i.id} style={{ background: S.bg3, border: `1px solid ${S.border}`, borderRadius: 12, padding: 12, display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 10, alignItems: "center" }}>
                  {i.thumbnail && (
                    <div style={{
                      width: 44, height: 44, borderRadius: 10, overflow: "hidden",
                      background: S.bg2, border: `1px solid ${S.border}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <img src={i.thumbnail} alt={i.product_name || "Product"} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{i.product_name || i.raw_input}</div>
                    <div style={{ fontSize: 11, color: S.muted }}>
                      {i.category || "General"} · Target {i.budget_max ? `₹${Number(i.budget_max).toLocaleString()}` : "—"}
                    </div>
                  </div>
                  <div style={{ color: i.deal_found ? S.green : S.muted, fontSize: 12 }}>
                      {i.deal_found ? "Deal Found" : "Tracking"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ ...card, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 600 }}>Payment Optimizer</div>
                <span style={{ fontSize: 11, color: S.muted }}>Pine Labs</span>
              </div>
              <div style={{ marginTop: 12, background: "#FFF1E8", border: `1px solid ${S.brand}40`, borderRadius: 12, padding: 12 }}>
              <div style={{ fontSize: 12, color: S.muted }}>Recommended</div>
                {payLoading && <div style={{ color: S.muted, fontSize: 12, marginTop: 6 }}>Calculating…</div>}
                {!payLoading && payOptions[0] && (
                  <>
                    <div style={{ fontWeight: 700, marginTop: 4 }}>{payOptions[0].method}</div>
                    <div style={{ color: S.green, fontSize: 12 }}>Save ₹{Number(payOptions[0].savings || 0).toLocaleString()}</div>
                  </>
                )}
                <button
                  onClick={() => {
                    if (!featuredDeal?.current_price) {
                      if (featuredIntent) checkDeal(featuredIntent.id);
                      return;
                    }
                    const product = {
                      title: featuredIntent?.product_name || featuredIntent?.raw_input || "Product",
                      price: Number(featuredDeal.current_price),
                      price_str: `₹${Number(featuredDeal.current_price).toLocaleString()}`,
                      source: featuredDeal.best_store || "Store",
                      link: featuredDeal.product_url || "",
                    };
                    cacheCheckoutProduct(product);
                    navigate("/checkout", { state: { product } });
                  }}
                  style={{ marginTop: 10, width: "100%", background: S.brand, border: "none", color: "#071014", borderRadius: 10, padding: "10px 12px", fontWeight: 700 }}
                >
                  One‑Click Checkout
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Search
// ─────────────────────────────────────────────────────────────────────────
function SearchPage({ initialQuery = "" }) {
  const [query, setQuery] = useState(initialQuery || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const EXAMPLES = [
    "iPhone 15 128GB",
    "Nike running shoes men",
    "Samsung 65 inch 4K TV",
    "Boat Airdopes 141",
    "Levi's jeans 32 size",
    "HP laptop 16GB RAM",
  ];

  const handleSearch = useCallback(async (q = query) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError("");
    setLoading(true);
    try {
      const results = await searchProducts(trimmed);
      navigate("/results", { state: { results, query: trimmed } });
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || "Search failed";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [query, navigate]);

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery);
      handleSearch(initialQuery);
    }
  }, [initialQuery]);

  return (
    <PageShell>
      <div style={{ minHeight: "60vh", display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center", padding: "24px" }}>
        <motion.div
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{ width: "100%", maxWidth: 620, position: "relative" }}
      >
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 56, height: 56, borderRadius: 16,
            background: `linear-gradient(135deg, ${S.brand}, ${S.brandD})`,
            marginBottom: 16,
          }}>
            <Zap size={26} color="#fff" />
          </div>
          <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: -0.5 }}>ShopAgent</h1>
          <p style={{ color: S.muted, fontSize: 15, marginTop: 8 }}>
            Search once. Compare Amazon, Flipkart, Myntra & Meesho. Pay the least.
          </p>
          <button
            onClick={() => navigate("/watchlist")}
            style={{
              marginTop: 14, background: "transparent", border: `1px solid ${S.border}`,
              borderRadius: 10, padding: "8px 14px", fontSize: 12,
              color: S.muted, cursor: "pointer", fontFamily: "inherit",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = S.brand; e.currentTarget.style.color = S.text; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = S.border; e.currentTarget.style.color = S.muted; }}
          >
            My Watchlist
          </button>
        </div>

        {/* Search box */}
        <div style={{ display: "flex", gap: 10 }}>
          <div style={{ flex: 1, position: "relative" }}>
            <Search size={18} style={{
              position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)",
              color: S.muted, pointerEvents: "none",
            }} />
            <input
              style={{ ...inputStyle, paddingLeft: 44 }}
              placeholder="What do you want to buy?"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              onFocus={(e) => e.target.style.borderColor = S.brand}
              onBlur={(e) => e.target.style.borderColor = S.border}
              autoFocus
            />
          </div>
          <button
            style={btnPrimary}
            onClick={() => handleSearch()}
            disabled={loading || !query.trim()}
            onMouseEnter={(e) => e.currentTarget.style.background = S.brandD}
            onMouseLeave={(e) => e.currentTarget.style.background = S.brand}
          >
            {loading
              ? <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
              : <><Search size={18} /> Search</>
            }
          </button>
        </div>

        {/* Error */}
        {error && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            style={{
              marginTop: 12, padding: "12px 16px", borderRadius: 10,
              background: "rgba(240,96,96,0.1)", border: "1px solid rgba(240,96,96,0.3)",
              color: S.red, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
            }}
          >
            <AlertCircle size={15} />
            {error}
          </motion.div>
        )}

        {/* Example queries */}
        <div style={{ marginTop: 28 }}>
          <p style={{ color: S.faint, fontSize: 12, marginBottom: 10, textAlign: "center" }}>
            Try these
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {EXAMPLES.map((ex) => (
              <button key={ex}
                onClick={() => { setQuery(ex); handleSearch(ex); }}
                style={{
                  background: "transparent", border: `1px solid ${S.border}`,
                  borderRadius: 20, padding: "6px 14px", fontSize: 13,
                  color: S.muted, cursor: "pointer", transition: "all 0.15s",
                  fontFamily: "inherit",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = S.brand;
                  e.currentTarget.style.color = S.text;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = S.border;
                  e.currentTarget.style.color = S.muted;
                }}
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        {/* Store logos */}
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 36 }}>
          {Object.entries(SOURCE_META).map(([name, meta]) => (
            <div key={name} style={{
              background: meta.bg, border: `1px solid ${meta.color}25`,
              borderRadius: 8, padding: "5px 12px",
              fontSize: 12, fontWeight: 600, color: meta.color,
            }}>
              {name}
            </div>
          ))}
        </div>
        </motion.div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Results
// ─────────────────────────────────────────────────────────────────────────
function ResultsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { results = [], query = "" } = location.state ?? {};

  const [newQuery, setNewQuery] = useState(query);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState(results);
  const [error, setError] = useState("");
  const [filterSource, setFilterSource] = useState("All");
  const [sortBy, setSortBy] = useState("price");
  const [expandedId, setExpandedId] = useState(null);
  const [watchingId, setWatchingId] = useState(null);
  const [watchMsg, setWatchMsg] = useState("");

  const handleSearch = async () => {
    const trimmed = newQuery.trim();
    if (!trimmed) return;
    setError("");
    setLoading(true);
    try {
      const data = await searchProducts(trimmed);
      setItems(data);
      setFilterSource("All");
    } catch (err) {
      setError(err.response?.data?.detail || err.message || "Search failed");
    } finally {
      setLoading(false);
    }
  };

  // Available sources from actual results
  const sources = ["All", ...new Set(items.map((i) => i.source))];

  const filtered = items
    .filter((i) => filterSource === "All" || i.source === filterSource)
    .sort((a, b) => {
      if (sortBy === "price") return a.price - b.price;
      if (sortBy === "rating") return (b.rating ?? 0) - (a.rating ?? 0);
      return 0;
    });

  const cheapest = filtered[0];

  const handleBuy = (product) => {
    cacheCheckoutProduct(product);
    navigate("/checkout", { state: { product } });
  };

  const handleWatch = async (product, idx) => {
    setWatchMsg("");
    setWatchingId(idx);
    try {
      const intent = await extractIntent(product.title, product.link || undefined);
      intent.thumbnail = product.thumbnail || "";
      intent.product_url = product.link || "";
      if (!intent.product_name) intent.product_name = product.title;
      await saveIntent(intent, "demo");
      setWatchMsg("Added to watchlist.");
    } catch (err) {
      setWatchMsg(err.response?.data?.detail || err.message || "Failed to watch product");
    } finally {
      setWatchingId(null);
    }
  };

  return (
    <PageShell>
      <div style={{ minHeight: "70vh", padding: "0 0 60px" }}>
      {/* Header / search bar */}
      <div style={{
        position: "sticky", top: 0, zIndex: 30,
        background: `${S.bg0}e0`, backdropFilter: "blur(12px)",
        borderBottom: `1px solid ${S.border}`,
        padding: "14px 24px",
      }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={() => navigate("/")}
            style={{
              background: S.bg2, border: `1px solid ${S.border}`,
              borderRadius: 10, padding: "10px 14px", color: S.muted,
              cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13,
              fontFamily: "inherit",
            }}
          >
            <ArrowLeft size={15} /> Home
          </button>
          <div style={{ flex: 1, position: "relative" }}>
            <Search size={16} style={{
              position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)",
              color: S.muted, pointerEvents: "none",
            }} />
            <input
              style={{ ...inputStyle, paddingLeft: 40, paddingTop: 10, paddingBottom: 10 }}
              value={newQuery}
              onChange={(e) => setNewQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              onFocus={(e) => e.target.style.borderColor = S.brand}
              onBlur={(e) => e.target.style.borderColor = S.border}
            />
          </div>
          <button
            style={{ ...btnPrimary, padding: "10px 20px" }}
            onClick={handleSearch}
            disabled={loading}
            onMouseEnter={(e) => e.currentTarget.style.background = S.brandD}
            onMouseLeave={(e) => e.currentTarget.style.background = S.brand}
          >
            {loading
              ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
              : <RefreshCw size={16} />
            }
            {loading ? "Searching…" : "Search"}
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px" }}>
        {/* Error */}
        {error && (
          <div style={{
            marginBottom: 16, padding: "12px 16px", borderRadius: 10,
            background: "rgba(240,96,96,0.1)", border: "1px solid rgba(240,96,96,0.3)",
            color: S.red, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
          }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {watchMsg && (
          <div style={{
            marginBottom: 16, padding: "12px 16px", borderRadius: 10,
            background: "rgba(34,211,158,0.08)", border: "1px solid rgba(34,211,158,0.3)",
            color: S.green, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
          }}>
            <CheckCircle2 size={15} /> {watchMsg}
          </div>
        )}

        {/* No results */}
        {!loading && filtered.length === 0 && (
          <div style={{
            ...card, padding: "60px 24px", textAlign: "center", marginTop: 40,
          }}>
            <Package size={48} style={{ color: S.faint, marginBottom: 16 }} />
            <p style={{ color: S.muted, fontSize: 16 }}>No results found for "{query}"</p>
            <p style={{ color: S.faint, fontSize: 13, marginTop: 8 }}>
              Try a different search term or check your SerpAPI key.
            </p>
          </div>
        )}

        {filtered.length > 0 && (
          <>
            {/* Summary bar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                          flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
              <div>
                <p style={{ fontSize: 18, fontWeight: 600 }}>
                  {filtered.length} result{filtered.length !== 1 ? "s" : ""} for
                  <span style={{ color: S.brand }}> "{query}"</span>
                </p>
                {cheapest && (
                  <p style={{ color: S.green, fontSize: 13, marginTop: 3, display: "flex", alignItems: "center", gap: 5 }}>
                    <TrendingDown size={13} />
                    Cheapest: {cheapest.price_str} on {cheapest.source}
                  </p>
                )}
              </div>

              {/* Filters */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {/* Source filter */}
                <div style={{ display: "flex", gap: 6 }}>
                  {sources.map((s) => (
                    <button key={s}
                      onClick={() => setFilterSource(s)}
                      style={{
                        padding: "6px 14px", borderRadius: 20, fontSize: 13,
                        border: `1px solid ${filterSource === s ? S.brand : S.border}`,
                        background: filterSource === s ? `${S.brand}18` : S.bg2,
                        color: filterSource === s ? S.brand : S.muted,
                        cursor: "pointer", fontFamily: "inherit",
                        transition: "all 0.15s",
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {/* Sort */}
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  style={{
                    ...inputStyle, width: "auto", padding: "6px 14px",
                    fontSize: 13, cursor: "pointer",
                  }}
                >
                  <option value="price">Sort: Lowest price</option>
                  <option value="rating">Sort: Best rated</option>
                </select>
              </div>
            </div>

            {/* Best deal highlight */}
            {cheapest && filterSource === "All" && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  ...card,
                  border: `1px solid ${S.green}40`,
                  background: `rgba(34,211,158,0.05)`,
                  padding: "16px 20px",
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  flexWrap: "wrap",
                }}
              >
                <div style={{
                  background: `${S.green}18`, border: `1px solid ${S.green}30`,
                  borderRadius: 10, padding: "8px 14px", display: "flex",
                  alignItems: "center", gap: 6, flexShrink: 0,
                }}>
                  <Zap size={15} color={S.green} />
                  <span style={{ color: S.green, fontWeight: 700, fontSize: 13 }}>Best Price</span>
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 600, fontSize: 15, lineHeight: 1.3 }}>{cheapest.title}</p>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                    <SourceBadge source={cheapest.source} />
                    <Stars rating={cheapest.rating} reviews={cheapest.reviews} />
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <p style={{ fontSize: 24, fontWeight: 700, color: S.green }}>{cheapest.price_str}</p>
                  <button
                    onClick={() => handleBuy(cheapest)}
                    style={{ ...btnPrimary, padding: "9px 20px", fontSize: 13, marginTop: 6,
                             background: S.green, color: S.bg0 }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = "0.9"}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = "1"}
                  >
                    <ShoppingCart size={15} /> Buy Now
                  </button>
                </div>
              </motion.div>
            )}

            {/* Product grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
              {filtered.map((item, idx) => {
                const isExpanded = expandedId === idx;
                const isCheapest = item === cheapest && filterSource === "All";
                return (
                  <motion.div
                    key={`${item.source}-${idx}`}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(idx * 0.04, 0.4) }}
                    style={{
                      ...card,
                      border: isCheapest
                        ? `1px solid ${S.green}40`
                        : `1px solid ${S.border}`,
                      overflow: "hidden",
                      position: "relative",
                      transition: "border-color 0.2s, transform 0.15s",
                      cursor: "pointer",
                    }}
                    whileHover={{ y: -2 }}
                  >
                    <div style={{ position: "absolute", top: 12, left: 12, zIndex: 2, display: "flex", gap: 6 }}>
                      <SourceBadge source={item.source} />
                      {isCheapest && (
                        <span style={{
                          background: `${S.green}12`, color: S.green,
                          border: `1px solid ${S.green}30`,
                          borderRadius: 999, padding: "2px 8px", fontSize: 10, fontWeight: 600,
                        }}>
                          Best
                        </span>
                      )}
                    </div>
                    {/* Thumbnail */}
                    {item.thumbnail && (
                      <div style={{
                        width: "100%", height: 170, overflow: "hidden",
                        background: S.bg2, display: "flex",
                        alignItems: "center", justifyContent: "center",
                      }}>
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }}
                          onError={(e) => { e.target.style.display = "none"; }}
                        />
                      </div>
                    )}

                    <div style={{ padding: 16 }}>
                      {/* Title */}
                      <p
                        style={{
                          fontSize: 14, fontWeight: 500, lineHeight: 1.45,
                          color: S.text, marginBottom: 8,
                          display: "-webkit-box", WebkitLineClamp: isExpanded ? "none" : 2,
                          WebkitBoxOrient: "vertical", overflow: "hidden",
                        }}
                      >
                        {item.title}
                      </p>

                      {/* Rating */}
                      <Stars rating={item.rating} reviews={item.reviews} />

                      {/* Delivery */}
                      {item.delivery && (
                        <p style={{ fontSize: 12, color: S.green, marginTop: 4 }}>
                          {item.delivery}
                        </p>
                      )}

                      {/* Price + actions */}
                      <div style={{ display: "flex", alignItems: "center",
                                    justifyContent: "space-between", marginTop: 12, gap: 8 }}>
                        <span style={{ fontSize: 22, fontWeight: 700, color: S.brand }}>
                          {item.price_str}
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          {item.link && (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                padding: "8px 10px", borderRadius: 9,
                                background: S.bg3, border: `1px solid ${S.border}`,
                                color: S.muted, display: "flex", alignItems: "center",
                                textDecoration: "none", transition: "color 0.15s",
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.color = S.text}
                              onMouseLeave={(e) => e.currentTarget.style.color = S.muted}
                              title="View on site"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                          <button
                            onClick={() => handleWatch(item, idx)}
                            disabled={watchingId === idx}
                            style={{
                              background: "transparent",
                              border: `1px solid ${S.border}`,
                              color: S.text,
                              borderRadius: 9,
                              padding: "8px 10px",
                              fontSize: 12,
                              cursor: "pointer",
                            }}
                            title="Track this product"
                          >
                            {watchingId === idx ? <Loader2 size={14} /> : "Track"}
                          </button>
                          <button
                            onClick={() => handleBuy(item)}
                            style={{
                              ...btnPrimary, padding: "8px 16px", fontSize: 13,
                              flex: 1, justifyContent: "center",
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = S.brandD}
                            onMouseLeave={(e) => e.currentTarget.style.background = S.brand}
                          >
                            <ShoppingCart size={14} /> Buy
                          </button>
                        </div>
                      </div>

                      {/* Expand toggle */}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : idx)}
                        style={{
                          marginTop: 8, background: "none", border: "none",
                          color: S.faint, fontSize: 12, cursor: "pointer",
                          display: "flex", alignItems: "center", gap: 4,
                          fontFamily: "inherit", padding: 0,
                        }}
                      >
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {isExpanded ? "Less" : "Full title"}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Checkout
// ─────────────────────────────────────────────────────────────────────────
function CheckoutPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [product, setProduct] = useState(location.state?.product || readCheckoutProduct());

  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [paymentOptions, setPaymentOptions] = useState([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [voiceCards, setVoiceCards] = useState([]);
  const [voiceInput, setVoiceInput] = useState("");
  const [voiceHistory, setVoiceHistory] = useState([]);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceReply, setVoiceReply] = useState("");
  const [voiceAction, setVoiceAction] = useState(null);
  const [voiceOrder, setVoiceOrder] = useState(null);
  const [voiceStatus, setVoiceStatus] = useState(null);
  const [voicePolling, setVoicePolling] = useState(false);
  const [voiceSelectedCard, setVoiceSelectedCard] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  useEffect(() => {
    if (location.state?.product) {
      cacheCheckoutProduct(location.state.product);
      setProduct(location.state.product);
    }
  }, [location.state]);

  useEffect(() => {
    let mounted = true;
    voiceGetCards("demo_customer")
      .then((cards) => { if (mounted) setVoiceCards(cards || []); })
      .catch(() => { if (mounted) setVoiceCards([]); });
    return () => { mounted = false; };
  }, []);

  if (!product) {
    return (
      <PageShell>
        <div style={{ minHeight: "60vh", display: "flex", flexDirection: "column",
                      alignItems: "center", justifyContent: "center", gap: 16 }}>
          <Package size={40} style={{ color: S.faint }} />
          <p style={{ color: S.muted }}>No product selected.</p>
          <button onClick={() => navigate("/search")} style={btnPrimary}>
            <ArrowLeft size={15} /> Search Products
          </button>
        </div>
      </PageShell>
    );
  }

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setPaymentLoading(true);
      try {
        const options = await optimizePayment(product.price, [
          { source: product.source, price: product.price },
        ]);
        if (mounted) setPaymentOptions(options || []);
      } catch {
        if (mounted) setPaymentOptions([]);
      } finally {
        if (mounted) setPaymentLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, [product.price, product.source]);

  const speak = (text) => {
    if (!voiceEnabled) return;
    try {
      const utter = new SpeechSynthesisUtterance(text || "Okay.");
      utter.lang = "en-IN";
      utter.onstart = () => setVoiceSpeaking(true);
      utter.onend = () => setVoiceSpeaking(false);
      utter.onerror = () => setVoiceSpeaking(false);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  const handleVoiceSend = async () => {
    if (!voiceInput.trim()) return;
    setVoiceLoading(true);
    setVoiceError("");
    setVoiceReply("");
    setVoiceAction(null);
    try {
      const history = [...voiceHistory, { role: "user", content: voiceInput.trim() }];
      const res = await voiceChat({
        message: voiceInput.trim(),
        history,
        customer_id: "demo_customer",
        selected_card_id: voiceSelectedCard ? Number(voiceSelectedCard) : undefined,
      });
      const reply = res.reply || "";
      const newHistory = [...history, { role: "assistant", content: reply }];
      setVoiceHistory(newHistory);
      setVoiceReply(reply);
      if (res.action) {
        setVoiceAction(res.action);
      }
      setVoiceInput("");
      speak(reply);
    } catch (err) {
      setVoiceError(err.response?.data?.detail || err.message || "Voice chat failed");
    } finally {
      setVoiceLoading(false);
    }
  };

  const handleVoicePay = async () => {
    if (!voiceAction) return;
    setVoiceLoading(true);
    setVoiceError("");
    try {
      const res = await voiceCreateOrder({
        customer_id: "demo_customer",
        customer_name: voiceAction.customer_name || "Customer",
        card_id: voiceAction.card_id,
        product: voiceAction.product,
        amount_inr: voiceAction.amount_inr,
        coupon: voiceAction.coupon || null,
        final_amount_inr: voiceAction.final_amount_inr || voiceAction.amount_inr,
      });
      setVoiceOrder(res);
      setVoiceStatus(null);
      speak("Payment proceeding. Please complete the payment.");
      if (res.redirect_url) {
        window.open(res.redirect_url, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setVoiceError(err.response?.data?.detail || err.message || "Create order failed");
    } finally {
      setVoiceLoading(false);
    }
  };

  const pollVoiceStatus = async () => {
    if (!voiceOrder?.order_id) return;
    setVoicePolling(true);
    try {
      const res = await voiceOrderStatus(voiceOrder.order_id);
      setVoiceStatus(res);
      if (res.voice_message) speak(res.voice_message);
    } catch (err) {
      setVoiceError(err.response?.data?.detail || err.message || "Status check failed");
    } finally {
      setVoicePolling(false);
    }
  };

  const handleVoiceMic = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError("Speech recognition not supported in this browser.");
      return;
    }
    const recog = new SpeechRecognition();
    recog.lang = "en-IN";
    recog.interimResults = false;
    recog.onstart = () => setVoiceListening(true);
    recog.onend = () => setVoiceListening(false);
    recog.onerror = () => {
      setVoiceListening(false);
      setVoiceError("Speech recognition error.");
    };
    recog.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript || "";
      if (text) {
        setVoiceInput(text);
        const lower = text.toLowerCase();
        if (voiceAction && /yes|proceed|confirm|pay now|go ahead|continue/.test(lower)) {
          handleVoicePay();
        } else {
          setTimeout(() => handleVoiceSend(), 0);
        }
      }
    };
    recog.start();
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Name is required";
    if (!form.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) e.email = "Valid email required";
    if (!form.phone.match(/^\d{10}$/)) e.phone = "10-digit phone number required";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handlePay = async () => {
    if (!validate()) return;
    setApiError("");
    setLoading(true);
    try {
      const result = await createCheckout({
        product_title: product.title,
        price: product.price,
        source: product.source,
        product_link: product.link || "",
        product_thumbnail: product.thumbnail || "",
        customer_name: form.name,
        customer_email: form.email,
        customer_phone: form.phone,
        preferred_payment_method: paymentOptions[0]?.method || undefined,
      });

      // Pine Labs redirect (or test mode success page)
      if (result.redirect_url) {
        window.location.href = result.redirect_url;
      } else {
        navigate("/payment-success", {
          state: {
            order_id: result.order_id,
            amount: result.amount,
            product: product.title,
            source: product.source,
          },
        });
      }
    } catch (err) {
      setApiError(err.response?.data?.detail || err.message || "Payment initiation failed");
    } finally {
      setLoading(false);
    }
  };

  const Field = ({ id, label, type = "text", placeholder, maxLength }) => (
    <div>
      <label style={{ display: "block", fontSize: 13, color: S.muted, marginBottom: 6 }}>
        {label}
      </label>
      <input
        type={type}
        style={{
          ...inputStyle,
          width: "100%",
          boxSizing: "border-box",
          borderColor: errors[id] ? S.red : S.border,
        }}
        placeholder={placeholder}
        value={form[id]}
        maxLength={maxLength}
        onChange={(e) => {
          setForm((f) => ({ ...f, [id]: e.target.value }));
          setErrors((er) => ({ ...er, [id]: "" }));
        }}
        onFocus={(e) => !errors[id] && (e.target.style.borderColor = S.brand)}
        onBlur={(e) => !errors[id] && (e.target.style.borderColor = S.border)}
      />
      {errors[id] && (
        <p style={{ color: S.red, fontSize: 12, marginTop: 4 }}>{errors[id]}</p>
      )}
    </div>
  );

  return (
    <PageShell>
      <div style={{ minHeight: "60vh", padding: "10px 0" }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        {/* Back */}
        <button
          onClick={() => navigate(-1)}
          style={{
            background: "none", border: "none", color: S.muted,
            cursor: "pointer", display: "flex", alignItems: "center",
            gap: 6, fontSize: 14, marginBottom: 28, fontFamily: "inherit",
            padding: 0,
          }}
        >
          <ArrowLeft size={16} /> Back to results
        </button>

        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>Checkout</h1>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(320px, 380px)", gap: 20, alignItems: "start" }}>
          {/* Left: customer form */}
          <div style={{ ...card, padding: 28 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20 }}>Your Details</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <Field id="name"  label="Full Name"    placeholder="Gopinath Chennamsetti" />
              <Field id="email" label="Email Address" type="email" placeholder="you@example.com" />
              <Field id="phone" label="Mobile Number" type="tel" placeholder="9876543210" maxLength={10} />
            </div>

            {/* Best payment method */}
            <div style={{ ...card, padding: 16, marginTop: 18, background: S.bg3 }}>
              <p style={{ fontSize: 12, color: S.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Best payment method
              </p>
              {paymentLoading && (
                <p style={{ color: S.muted, fontSize: 13, marginTop: 8 }}>Calculating…</p>
              )}
              {!paymentLoading && paymentOptions.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontSize: 14, fontWeight: 600 }}>{paymentOptions[0].method}</p>
                  <p style={{ color: S.green, fontSize: 13, marginTop: 4 }}>
                    Save ₹{Number(paymentOptions[0].savings || 0).toLocaleString()}
                  </p>
                </div>
              )}
            </div>

            {apiError && (
              <div style={{
                marginTop: 16, padding: "12px 16px", borderRadius: 10,
                background: "rgba(240,96,96,0.1)", border: "1px solid rgba(240,96,96,0.3)",
                color: S.red, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
              }}>
                <AlertCircle size={15} /> {apiError}
              </div>
            )}

            <button
              onClick={handlePay}
              disabled={loading}
              style={{
                ...btnPrimary, marginTop: 24, width: "100%",
                justifyContent: "center", padding: "15px 24px",
                fontSize: 15, opacity: loading ? 0.7 : 1,
              }}
              onMouseEnter={(e) => !loading && (e.currentTarget.style.background = S.brandD)}
              onMouseLeave={(e) => e.currentTarget.style.background = S.brand}
            >
              {loading
                ? <><Loader2 size={17} style={{ animation: "spin 1s linear infinite" }} /> Processing…</>
                : <><CreditCard size={17} /> Pay {product.price_str} via Pine Labs</>
              }
            </button>

            <div style={{
              display: "flex", alignItems: "center", gap: 6,
              justifyContent: "center", marginTop: 12,
            }}>
              <Shield size={13} style={{ color: S.green }} />
              <span style={{ fontSize: 12, color: S.faint }}>
                Secured by Pine Labs payment gateway
              </span>
            </div>
          </div>

          {/* Right: order summary + voice agent */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            {false && (
            <div style={{ ...card, padding: 18, overflow: "hidden" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 600 }}>Voice Pay (Before Payment)</div>
                <label style={{ fontSize: 11, color: S.muted }}>
                  <input
                    type="checkbox"
                    checked={voiceEnabled}
                    onChange={(e) => setVoiceEnabled(e.target.checked)}
                    style={{ marginRight: 6 }}
                  />
                  Voice output
                </label>
              </div>
              <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    value={voiceInput}
                    onChange={(e) => setVoiceInput(e.target.value)}
                    placeholder={`Pay ${product.price_str} for ${product.title}`}
                    style={{ ...inputStyle, background: S.bg3, flex: "1 1 200px", minWidth: 0 }}
                    onKeyDown={(e) => e.key === "Enter" && handleVoiceSend()}
                  />
                  <button
                    onClick={handleVoiceMic}
                    style={{ ...btnPrimary, padding: "12px 14px", background: S.bg3, color: S.text, border: `1px solid ${S.border}`, flex: "0 0 auto" }}
                    title="Use microphone"
                  >
                    {voiceListening ? "Listening…" : "Mic"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <select
                    value={voiceSelectedCard}
                    onChange={(e) => setVoiceSelectedCard(e.target.value)}
                    style={{ ...inputStyle, width: "auto", padding: "10px 12px", background: S.bg3, flex: "1 1 160px", minWidth: 0 }}
                  >
                    <option value="">Auto-select card</option>
                    {voiceCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.card_alias} ••{c.last4}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleVoiceSend}
                    disabled={voiceLoading || !voiceInput.trim()}
                    style={{ ...btnPrimary, padding: "10px 16px", flex: "0 0 auto" }}
                  >
                    {voiceLoading ? "Sending…" : "Send"}
                  </button>
                </div>
                {voiceReply && (
                  <div style={{ background: S.bg3, border: `1px solid ${S.border}`, borderRadius: 10, padding: "10px 12px", fontSize: 13 }}>
                    {voiceReply}
                  </div>
                )}
                {voiceAction && (
                  <div style={{ background: "rgba(34,211,158,0.08)", border: `1px solid ${S.green}30`, borderRadius: 10, padding: "10px 12px", fontSize: 12 }}>
                    Ready to pay: <strong>{voiceAction.product}</strong> · ₹{Number(voiceAction.amount_inr).toLocaleString()}
                    <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                      <button onClick={handleVoicePay} style={{ ...btnPrimary, padding: "8px 12px", background: S.green, color: S.bg0 }}>
                        Proceed to Pay
                      </button>
                      <button
                        onClick={() => setVoiceAction(null)}
                        style={{ ...btnPrimary, padding: "8px 12px", background: S.bg3, color: S.text, border: `1px solid ${S.border}` }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
                {voiceOrder && (
                  <div style={{ background: S.bg3, border: `1px solid ${S.border}`, borderRadius: 10, padding: "10px 12px", fontSize: 12 }}>
                    Order: {voiceOrder.order_id}
                    <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                      <button
                        onClick={pollVoiceStatus}
                        disabled={voicePolling}
                        style={{ ...btnPrimary, padding: "8px 12px", background: S.bg3, color: S.text, border: `1px solid ${S.border}` }}
                      >
                        {voicePolling ? "Checking…" : "Check Status"}
                      </button>
                      {voiceOrder.redirect_url && (
                        <a
                          href={voiceOrder.redirect_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ ...btnPrimary, padding: "8px 12px", background: S.brand, color: "#071014", textDecoration: "none" }}
                        >
                          Open Pay
                        </a>
                      )}
                    </div>
                  </div>
                )}
                {voiceStatus && (
                  <div style={{ fontSize: 12, color: S.muted }}>
                    Status: {voiceStatus.order_status} · {voiceStatus.payment_status || "—"}
                    <div style={{ marginTop: 6, color: S.text }}>{voiceStatus.voice_message}</div>
                  </div>
                )}
                {voiceError && (
                  <div style={{ color: S.red, fontSize: 12 }}>
                    {voiceError}
                  </div>
                )}
                {voiceSpeaking && <div style={{ fontSize: 11, color: S.faint }}>Speaking…</div>}
                <div style={{ color: S.faint, fontSize: 11 }}>
                  Tip: say “pay {product.price_str} for {product.title}” then say your name and “yes”.
                </div>
              </div>
            </div>
            )}

            <div style={{ ...card, padding: 22 }}>
              <p style={{ fontSize: 12, color: S.muted, textTransform: "uppercase",
                          letterSpacing: "0.06em", marginBottom: 14 }}>
                Order Summary
              </p>

              {product.thumbnail && (
                <div style={{
                  width: "100%", height: 160, background: S.bg3,
                  borderRadius: 10, overflow: "hidden",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  marginBottom: 14,
                }}>
                  <img
                    src={product.thumbnail}
                    alt={product.title}
                    style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }}
                    onError={(e) => { e.target.style.display = "none"; }}
                  />
                </div>
              )}

              <p style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.4, marginBottom: 10 }}>
                {product.title}
              </p>

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                <SourceBadge source={product.source} />
                <Stars rating={product.rating} reviews={product.reviews} />
              </div>

              <div style={{ borderTop: `1px solid ${S.border}`, paddingTop: 14, display: "flex",
                            justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: S.muted, fontSize: 14 }}>Total</span>
                <span style={{ fontSize: 26, fontWeight: 700, color: S.green }}>
                  {product.price_str}
                </span>
              </div>
            </div>

            {/* Pine Labs badge */}
            <div style={{
              ...card, padding: "14px 18px",
              display: "flex", alignItems: "center", gap: 10,
            }}>
              <CreditCard size={18} style={{ color: S.brand, flexShrink: 0 }} />
              <div>
                <p style={{ fontSize: 13, fontWeight: 500 }}>Pine Labs Checkout</p>
                <p style={{ fontSize: 11, color: S.muted, marginTop: 2 }}>
                  Cards · UPI · Net banking · EMI
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Payment Success
// ─────────────────────────────────────────────────────────────────────────
function SuccessPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);

  // Accept state (from test mode redirect) OR query params (from Pine Labs callback)
  const orderId   = location.state?.order_id   || params.get("merchant_order_reference") || params.get("order_id")  || "—";
  const amount    = location.state?.amount      || params.get("amount")    || "—";
  const product   = location.state?.product     || params.get("product")   || "Your order";
  const source    = location.state?.source      || params.get("source")    || "";
  const isTest    = params.get("mode") === "test";
  const statusParam = params.get("status") || params.get("payment_status") || params.get("txn_status") || (isTest ? "TEST_INITIATED" : "PAID");
  const pineOrderId = params.get("order_id");
  useEffect(() => {
    if (orderId && orderId !== "—") {
      confirmOrder({ order_id: orderId, status: statusParam, pine_labs_order_id: pineOrderId || undefined })
        .catch(() => {});
    }
  }, [orderId, statusParam, pineOrderId]);

  useEffect(() => {
    const id = setTimeout(() => {
      const home = window.location.origin + "/";
      try { navigate("/"); } catch {}
      window.location.replace(home);
    }, 1200);
    return () => clearTimeout(id);
  }, [navigate]);

  return (
    <PageShell>
    <div style={{ minHeight: "60vh", display: "flex", alignItems: "center",
                  justifyContent: "center", padding: 24 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        style={{ ...card, padding: 48, maxWidth: 480, width: "100%", textAlign: "center" }}
      >
        {/* Check icon */}
        <motion.div
          initial={{ scale: 0 }} animate={{ scale: 1 }}
          transition={{ delay: 0.15, type: "spring", stiffness: 200 }}
          style={{
            width: 72, height: 72, borderRadius: "50%",
            background: `${S.green}18`, border: `2px solid ${S.green}40`,
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 24px",
          }}
        >
          <CheckCircle2 size={36} color={S.green} />
        </motion.div>

        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 8 }}>
          {isTest ? "Test Order Created!" : "Payment Successful!"}
        </h1>
        <p style={{ color: S.muted, fontSize: 15, marginBottom: 28 }}>
          {isTest
            ? "Test mode: Pine Labs credentials are not configured, so checkout skips the gateway redirect."
            : "Your payment has been processed successfully."
          }
        </p>

        {/* Order details */}
        <div style={{ ...{ background: S.bg3, borderRadius: 12, padding: "18px 20px" },
                      textAlign: "left", marginBottom: 28 }}>
          {[
            ["Order ID",  orderId],
            ["Product",   decodeURIComponent(product)],
            source && ["Platform", decodeURIComponent(source)],
            amount && ["Amount",   `₹${Number(amount).toLocaleString()}`],
            ["Status",    isTest ? "Test Initiated" : "Paid"],
          ].filter(Boolean).map(([k, v]) => (
            <div key={k} style={{
              display: "flex", justifyContent: "space-between",
              padding: "8px 0", borderBottom: `1px solid ${S.border}`,
              fontSize: 14,
            }}>
              <span style={{ color: S.muted }}>{k}</span>
              <span style={{ fontWeight: 500, maxWidth: 220,
                             textAlign: "right", wordBreak: "break-word" }}>{v}</span>
            </div>
          ))}
        </div>

        <button
          onClick={() => navigate("/")}
          style={{ ...btnPrimary, width: "100%", justifyContent: "center", padding: "14px 24px" }}
          onMouseEnter={(e) => e.currentTarget.style.background = S.brandD}
          onMouseLeave={(e) => e.currentTarget.style.background = S.brand}
        >
          <ArrowRight size={16} /> Search Again
        </button>
        <p style={{ color: S.faint, fontSize: 12, marginTop: 10 }}>
          Redirecting to home…
        </p>
        <button
          onClick={() => navigate("/orders")}
          style={{ ...btnPrimary, width: "100%", justifyContent: "center", padding: "14px 24px",
                   marginTop: 10, background: S.bg3, color: S.text, border: `1px solid ${S.border}` }}
          onMouseEnter={(e) => e.currentTarget.style.background = S.bg2}
          onMouseLeave={(e) => e.currentTarget.style.background = S.bg3}
        >
          <Package size={16} /> View Orders
        </button>
      </motion.div>
    </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Search (routing wrapper)
// ─────────────────────────────────────────────────────────────────────────
function SearchWrapper() {
  const location = useLocation();
  const stateQ = location.state?.q;
  return <SearchPage initialQuery={stateQ} />;
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Orders
// ─────────────────────────────────────────────────────────────────────────
function OrdersPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listOrders();
      setOrders(data || []);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <PageShell>
      <div style={{ minHeight: "60vh", padding: "10px 0" }}>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>Orders</h1>
            <p style={{ color: S.muted, fontSize: 13, marginTop: 4 }}>Latest 100 orders (local dev)</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => navigate("/")} style={{ ...btnPrimary, padding: "10px 16px" }}>
              <ArrowLeft size={14} /> Back
            </button>
            <button
              onClick={load}
              style={{ ...btnPrimary, padding: "10px 16px", background: S.bg3, color: S.text, border: `1px solid ${S.border}` }}
              onMouseEnter={(e) => e.currentTarget.style.background = S.bg2}
              onMouseLeave={(e) => e.currentTarget.style.background = S.bg3}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div style={{
            marginBottom: 16, padding: "12px 16px", borderRadius: 10,
            background: "rgba(240,96,96,0.1)", border: "1px solid rgba(240,96,96,0.3)",
            color: S.red, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
          }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {loading && (
          <div style={{ ...card, padding: 30, display: "flex", alignItems: "center", gap: 10 }}>
            <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
            <span style={{ color: S.muted }}>Loading orders…</span>
          </div>
        )}

        {!loading && orders.length === 0 && (
          <div style={{ ...card, padding: 60, textAlign: "center" }}>
            <Package size={40} style={{ color: S.faint, marginBottom: 12 }} />
            <p style={{ color: S.muted }}>No orders yet.</p>
          </div>
        )}

        {!loading && orders.length > 0 && (
          <div style={{ display: "grid", gap: 10 }}>
            {orders.map((o) => (
              <div key={o.id} style={{ ...card, padding: 16, display: "grid", gridTemplateColumns: "1fr auto", gap: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 12, alignItems: "center" }}>
                  {o.product_thumbnail && (
                    <div style={{
                      width: 56, height: 56, borderRadius: 12, overflow: "hidden",
                      background: S.bg2, border: `1px solid ${S.border}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <img src={o.product_thumbnail} alt={o.product_title || "Order"} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                  <p style={{ fontWeight: 600, fontSize: 14 }}>{o.product_title || "Order"}</p>
                  <p style={{ color: S.muted, fontSize: 12, marginTop: 4 }}>
                    {o.id} · {o.source || "—"} · {new Date(o.created_at).toLocaleString()}
                  </p>
                </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p style={{ fontWeight: 700, fontSize: 16 }}>₹{Number(o.amount).toLocaleString()}</p>
                  <p style={{ color: S.faint, fontSize: 12, marginTop: 4 }}>{o.status}</p>
                  {o.pine_labs_order_id && (
                    <p style={{ color: S.muted, fontSize: 11, marginTop: 4 }}>
                      PL: {o.pine_labs_order_id}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Watchlist
// ─────────────────────────────────────────────────────────────────────────
function WatchlistPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [budgetEdits, setBudgetEdits] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listIntents("demo");
      setItems(data || []);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || "Failed to load watchlist");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const statusColor = (s, deal) => {
    if (deal || s === "deal_found") return S.green;
    if (s === "purchased") return S.brand;
    return S.muted;
  };

  const saveBudget = async (intentId) => {
    const val = budgetEdits[intentId];
    if (!val || Number(val) <= 0) return;
    setSavingId(intentId);
    try {
      await updateIntent(intentId, { budget_max: Number(val) });
      setItems((prev) => prev.map((i) => (i.id === intentId ? { ...i, budget_max: Number(val) } : i)));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <PageShell>
      <div style={{ minHeight: "60vh", padding: "10px 0" }}>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>My Watchlist</h1>
            <p style={{ color: S.muted, fontSize: 13, marginTop: 4 }}>Intents you’re tracking</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => navigate("/")} style={{ ...btnPrimary, padding: "10px 16px" }}>
              <ArrowLeft size={14} /> Back
            </button>
            <button
              onClick={load}
              style={{ ...btnPrimary, padding: "10px 16px", background: S.bg3, color: S.text, border: `1px solid ${S.border}` }}
              onMouseEnter={(e) => e.currentTarget.style.background = S.bg2}
              onMouseLeave={(e) => e.currentTarget.style.background = S.bg3}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div style={{
            marginBottom: 16, padding: "12px 16px", borderRadius: 10,
            background: "rgba(240,96,96,0.1)", border: "1px solid rgba(240,96,96,0.3)",
            color: S.red, fontSize: 13, display: "flex", alignItems: "center", gap: 8,
          }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {loading && (
          <div style={{ ...card, padding: 30, display: "flex", alignItems: "center", gap: 10 }}>
            <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
            <span style={{ color: S.muted }}>Loading watchlist…</span>
          </div>
        )}

        {!loading && items.length === 0 && (
          <div style={{ ...card, padding: 60, textAlign: "center" }}>
            <Package size={40} style={{ color: S.faint, marginBottom: 12 }} />
            <p style={{ color: S.muted }}>No watched items yet.</p>
          </div>
        )}

        {!loading && items.length > 0 && (
          <div style={{ display: "grid", gap: 10 }}>
            {items.map((i) => (
              <div key={i.id} style={{ ...card, padding: 16, display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 12, alignItems: "center" }}>
                {i.thumbnail && (
                  <div style={{
                    width: 52, height: 52, borderRadius: 12, overflow: "hidden",
                    background: S.bg2, border: `1px solid ${S.border}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <img src={i.thumbnail} alt={i.product_name || "Product"} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontWeight: 600, fontSize: 14 }}>{i.product_name || i.raw_input || "Intent"}</p>
                  <p style={{ color: S.muted, fontSize: 12, marginTop: 4 }}>
                    {i.category || "—"} · Budget {i.budget_min ?? "—"} - {i.budget_max ?? "—"}
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p style={{ color: statusColor(i.status, i.deal_found), fontSize: 12, fontWeight: 700 }}>
                    {i.deal_found ? "Deal Found" : (i.status || "Watching")}
                  </p>
                  <p style={{ color: S.faint, fontSize: 11, marginTop: 4 }}>
                    {i.timestamp ? new Date(i.timestamp).toLocaleString() : ""}
                  </p>
                  <div style={{ marginTop: 8, display: "flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                    <input
                      type="number"
                      min={1}
                      placeholder="Target"
                      value={budgetEdits[i.id] ?? (i.budget_max || "")}
                      onChange={(e) => setBudgetEdits((m) => ({ ...m, [i.id]: e.target.value }))}
                      style={{ ...inputStyle, width: 110, padding: "6px 8px", fontSize: 12, background: S.bg3 }}
                    />
                    <button
                      onClick={() => saveBudget(i.id)}
                      disabled={savingId === i.id}
                      style={{ ...btnPrimary, padding: "6px 10px", fontSize: 12 }}
                    >
                      {savingId === i.id ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Insights
// ─────────────────────────────────────────────────────────────────────────
function InsightsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    listIntents("demo")
      .then((data) => { if (mounted) setItems(data || []); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const byCategory = items.reduce((acc, i) => {
    const key = i.category || "Uncategorized";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const categoryEntries = Object.entries(byCategory).sort((a, b) => b[1] - a[1]).slice(0, 6);

  const budgets = items.map((i) => Number(i.budget_max || 0)).filter((v) => Number.isFinite(v) && v > 0);
  const maxBudget = budgets.length ? Math.max(...budgets) : 1;

  const thumbnails = items.map((i) => i.thumbnail).filter(Boolean).slice(0, 12);

  const selectedItem = items.find((i) => i.id === selectedId) || items[0];

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!selectedItem?.id) return;
      setHistoryLoading(true);
      try {
        await refreshIntentPrice(selectedItem.id);
        const data = await getIntentPriceHistory(selectedItem.id, 730);
        if (mounted) setHistory(data || []);
      } finally {
        if (mounted) setHistoryLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, [selectedItem?.id]);

  const hashCode = (str) => {
    let h = 0;
    for (let i = 0; i < (str || "").length; i += 1) {
      h = (h << 5) - h + str.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h);
  };

  const buildSeries = (item) => {
    if (!item) return [];
    const seed = hashCode(item.id || item.product_name || item.raw_input || "x");
    const base = Number(item.budget_max || 15000) || 15000;
    const months = 24;
    const series = [];
    for (let i = months - 1; i >= 0; i -= 1) {
      const drift = Math.sin((seed % 10) + i / 3) * (base * 0.04);
      const noise = ((seed % (i + 7)) - 3) * (base * 0.003);
      const trend = (i - months / 2) * (base * 0.002);
      const value = Math.max(999, base + drift + noise + trend);
      series.push({ month: i, value: Math.round(value) });
    }
    return series;
  };

  const series = history.length
    ? history.map((p) => ({
        value: Number(p.price),
        date: p.collected_at,
      }))
    : buildSeries(selectedItem);
  const maxVal = series.length ? Math.max(...series.map((p) => p.value)) : 1;
  const minVal = series.length ? Math.min(...series.map((p) => p.value)) : 0;
  const range = Math.max(1, maxVal - minVal);
  const points = series.map((p, idx) => {
    const x = (idx / (series.length - 1 || 1)) * 100;
    const y = 100 - ((p.value - minVal) / range) * 100;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");

  return (
    <PageShell>
      <div style={{ minHeight: "60vh", padding: "10px 0" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 700 }}>Insights</h1>
              <p style={{ color: S.muted, fontSize: 13, marginTop: 4 }}>Wishlist trends and snapshots</p>
            </div>
          </div>

          {loading && (
            <div style={{ ...card, padding: 30, display: "flex", alignItems: "center", gap: 10 }}>
              <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
              <span style={{ color: S.muted }}>Loading insights…</span>
            </div>
          )}

          {!loading && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
              <div style={{ ...card, padding: 16, gridColumn: "1 / -1" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>2‑Year Price Trend</div>
                    <div style={{ fontSize: 11, color: S.muted, marginTop: 4 }}>
                      {history.length ? "Based on SerpAPI snapshots." : "Replace with real history when available."}
                    </div>
                  </div>
                  <select
                    value={selectedItem?.id || ""}
                    onChange={(e) => setSelectedId(e.target.value)}
                    style={{ ...inputStyle, width: "auto", padding: "8px 12px", background: S.bg3 }}
                  >
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.product_name || i.raw_input || "Item"}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={async () => {
                      if (!selectedItem?.id) return;
                      setHistoryLoading(true);
                      try {
                        await refreshIntentPrice(selectedItem.id);
                        const data = await getIntentPriceHistory(selectedItem.id, 730);
                        setHistory(data || []);
                      } finally {
                        setHistoryLoading(false);
                      }
                    }}
                    style={{ ...btnPrimary, padding: "8px 12px" }}
                  >
                    {historyLoading ? "Updating…" : "Update Price"}
                  </button>
                </div>
                {series.length < 7 ? (
                  <div style={{ color: S.muted, fontSize: 12 }}>
                    Collecting data… add at least 7 price points to see a trend.
                  </div>
                ) : (
                  <div style={{ width: "100%", height: 220 }}>
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%" }}>
                      <rect x="0" y="0" width="100" height="100" fill={S.bg2} />
                      <polyline
                        fill="none"
                        stroke={S.brand}
                        strokeWidth="1.6"
                        points={points}
                      />
                      <polyline
                        fill="none"
                        stroke="rgba(0,0,0,0.12)"
                        strokeWidth="0.6"
                        points={`0,100 100,100`}
                      />
                    </svg>
                  </div>
                )}
                {series.length >= 7 && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: S.muted, marginTop: 6 }}>
                    <span>24 months ago</span>
                    <span>Today</span>
                  </div>
                )}
                {series.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginTop: 12 }}>
                    {(() => {
                      const vals = series.map((p) => p.value);
                      const last = vals[vals.length - 1];
                      const min = Math.min(...vals);
                      const max = Math.max(...vals);
                      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
                      const first = vals[0];
                      const delta = first ? ((last - first) / first) * 100 : 0;
                      const metric = (label, value, tone) => (
                        <div style={{ background: S.bg3, border: `1px solid ${S.border}`, borderRadius: 10, padding: "8px 10px" }}>
                          <div style={{ fontSize: 11, color: S.muted }}>{label}</div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: tone || S.text }}>{value}</div>
                        </div>
                      );
                      return (
                        <>
                          {metric("Last", `₹${Math.round(last).toLocaleString()}`)}
                          {metric("Min", `₹${Math.round(min).toLocaleString()}`, S.green)}
                          {metric("Max", `₹${Math.round(max).toLocaleString()}`, S.red)}
                          {metric("Average", `₹${Math.round(avg).toLocaleString()}`)}
                          {metric("Δ%", `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%`, delta >= 0 ? S.red : S.green)}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Auth (Login / Signup)
// ─────────────────────────────────────────────────────────────────────────
function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submit = async () => {
    setError("");
    setSuccess("");
    if (!form.email || !form.password) {
      setError("Email and password required");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        await authSignup({ email: form.email, password: form.password });
        setSuccess("Account created. You can log in now.");
        setMode("login");
      } else {
        await authLogin({ email: form.email, password: form.password });
        setSuccess("Logged in.");
        try { localStorage.setItem("auth_user", "1"); } catch {}
        setTimeout(() => navigate("/"), 400);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.message || "Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageShell>
      <div style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ ...card, padding: 32, width: "100%", maxWidth: 420 }}>
          <div style={{ textAlign: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>Welcome to YaadKaro AI</div>
            <div style={{ fontSize: 12, color: S.muted, marginTop: 4 }}>Sign in to continue</div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 18 }}>
            <button
              onClick={() => setMode("login")}
              style={{
                ...btnPrimary,
                background: mode === "login" ? S.brand : "transparent",
                color: mode === "login" ? "#fff" : S.text,
                border: `1px solid ${S.border}`,
                padding: "8px 14px",
                borderRadius: 999,
              }}
            >
              Login
            </button>
            <button
              onClick={() => setMode("signup")}
              style={{
                ...btnPrimary,
                background: mode === "signup" ? S.brand : "transparent",
                color: mode === "signup" ? "#fff" : S.text,
                border: `1px solid ${S.border}`,
                padding: "8px 14px",
                borderRadius: 999,
              }}
            >
              Sign Up
            </button>
          </div>
          <div style={{ display: "grid", gap: 12 }}>
            <input
              style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
              placeholder="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
            <input
              style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
              placeholder="Password"
              type="password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
          </div>
          {error && <div style={{ color: S.red, fontSize: 12, marginTop: 10 }}>{error}</div>}
          {success && <div style={{ color: S.green, fontSize: 12, marginTop: 10 }}>{success}</div>}
          <button
            onClick={submit}
            disabled={loading}
            style={{ ...btnPrimary, width: "100%", justifyContent: "center", marginTop: 16 }}
          >
            {loading ? "Please wait…" : mode === "signup" ? "Create Account" : "Login"}
          </button>
        </div>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAGE: Logout
// ─────────────────────────────────────────────────────────────────────────
function LogoutPage() {
  useEffect(() => {
    try { localStorage.removeItem("auth_user"); } catch {}
  }, []);
  return (
    <PageShell>
      <div style={{ minHeight: "50vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ ...card, padding: 24, textAlign: "center" }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Signed out</div>
          <button
            onClick={() => window.location.replace("/auth")}
            style={{ ...btnPrimary, padding: "10px 16px" }}
          >
            Go to Login
          </button>
        </div>
      </div>
    </PageShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <BrowserRouter>
      <DealAlertBanner />
      <Routes>
        <Route path="/auth"            element={<AuthPage />} />
        <Route path="/logout"          element={<LogoutPage />} />
        <Route path="/"                element={<RequireAuth><DashboardPage /></RequireAuth>} />
        <Route path="/search"          element={<RequireAuth><SearchWrapper /></RequireAuth>} />
        <Route path="/results"         element={<RequireAuth><ResultsPage /></RequireAuth>} />
        <Route path="/checkout"        element={<RequireAuth><CheckoutPage /></RequireAuth>} />
        <Route path="/insights"        element={<RequireAuth><InsightsPage /></RequireAuth>} />
        <Route path="/payment-success" element={<RequireAuth><SuccessPage /></RequireAuth>} />
        <Route path="/orders"          element={<RequireAuth><OrdersPage /></RequireAuth>} />
        <Route path="/watchlist"       element={<RequireAuth><WatchlistPage /></RequireAuth>} />
        <Route path="*"                element={<RequireAuth><DashboardPage /></RequireAuth>} />
      </Routes>
    </BrowserRouter>
  );
}
