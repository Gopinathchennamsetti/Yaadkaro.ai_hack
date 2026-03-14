# n8n orchestration (local)

## Start n8n
```bash
cd n8n
docker compose up
```

Open: http://localhost:5678

## Simple orchestrator workflow (manual)
Create a workflow with:

1) **Webhook** node (method: POST), path: `/shopagent/recommend`
2) **HTTP Request** node
   - Method: `POST`
   - URL: `http://host.docker.internal:8001/api/agent/recommend`
   - Send Body: JSON
   - JSON Body:
     - `query`: `{{$json.body.query}}`
     - `max_results`: `{{$json.body.max_results || 20}}`
3) **Respond to Webhook** node: respond with the HTTP Request output

Notes:
- If your backend runs on a different port, update the URL accordingly.
- On Linux, `host.docker.internal` may not resolve by default; use your host IP instead.

## Import a ready workflow (recommended)
A ready-to-import workflow JSON is included at `n8n/shopagent-recommend-workflow.json`.

1) Open n8n at http://localhost:5678
2) Click **Import** → **From File**
3) Select `n8n/shopagent-recommend-workflow.json`

If your backend runs on a different port, update the HTTP Request node URL after import.

## Import workflows that use `BACKEND_URL`
If you want the HTTP Request node to read the backend base URL from environment variables, use:
- `n8n/shopagent-recommend-workflow-env.json`
- `n8n/shopagent-search-workflow.json`

These use `BACKEND_URL` with a fallback to `http://host.docker.internal:8001`.

## Intent orchestration workflow
Import `n8n/intent_workflow.json` to get:
- Webhook → intent extract → save
- Scheduled deal checks every 2 hours
- Daily price refresh for wishlist items (feeds Insights)

After import:
1) Open the workflow and click **Activate** (top right).
2) In n8n, you should see the cron schedules running (Every 2 Hours + Daily Price Refresh).
