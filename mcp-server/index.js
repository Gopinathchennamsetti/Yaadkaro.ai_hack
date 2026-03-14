import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8001";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

const server = new McpServer({ name: "shopagent", version: "0.1.0" });

server.tool(
  "search_products",
  {
    query: z.string().min(1),
    max_results: z.number().int().min(1).max(50).optional(),
  },
  async ({ query, max_results }) => {
    const resp = await fetch(`${BACKEND_URL}/api/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, max_results: max_results ?? 20 }),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "agent_recommend",
  {
    query: z.string().min(1),
    max_results: z.number().int().min(1).max(50).optional(),
  },
  async ({ query, max_results }) => {
    const resp = await fetch(`${BACKEND_URL}/api/agent/recommend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, max_results: max_results ?? 20 }),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "create_checkout",
  {
    product_title: z.string().min(1),
    price: z.number().positive(),
    source: z.string().min(1),
    product_link: z.string().min(1),
    customer_name: z.string().min(1),
    customer_email: z.string().email(),
    customer_phone: z.string().min(8),
  },
  async (payload) => {
    const resp = await fetch(`${BACKEND_URL}/api/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "watch_product",
  {
    intent: z.record(z.any()),
    user_id: z.string().optional(),
  },
  async ({ intent, user_id }) => {
    const resp = await fetch(`${BACKEND_URL}/api/intents/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intent, user_id: user_id ?? "demo" }),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "check_deals",
  {
    intent_id: z.string().optional(),
    intent: z.record(z.any()).optional(),
    user_id: z.string().optional(),
  },
  async ({ intent_id, intent, user_id }) => {
    const resp = await fetch(`${BACKEND_URL}/api/deal-check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intent_id, intent, user_id: user_id ?? "demo" }),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "optimize_payment",
  {
    price: z.number().positive(),
    stores_result: z.array(z.record(z.any())).optional(),
  },
  async ({ price, stores_result }) => {
    const resp = await fetch(`${BACKEND_URL}/api/optimize-payment`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ price, stores_result }),
    });
    const data = await resp.json();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.resource(
  "readme",
  new ResourceTemplate("shopagent://readme", { list: undefined }),
  async (uri) => {
    const readmePath = path.join(repoRoot, "Readme.md");
    const text = fs.readFileSync(readmePath, "utf8");
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
