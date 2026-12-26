# Architecture
```mermaid
flowchart LR
  Browser --> Web[Next.js web] -->|/api proxy| API[Express API]
  API --> Agent --> Gemini
  Agent -->|MCP + user token| MCP[/mcp]
  External[External MCP client] --> MCP
  MCP --> S[services.ts]
  API --> S --> G[guardrails.ts]
  S --> DB[(PostgreSQL)]
```
- services.ts holds all commerce rules; REST and MCP only validate and format. guardrails.ts holds diet, allergen, hours and hashing checks.
- Data: User 1-1 UserProfile, Cart, ChatSession; User 1-n Order, Confirmation; Restaurant 1-n Dish; Order 1-n OrderItem, OrderStatusHistory; Order 1-1 Confirmation (unique, so no duplicates).
- MCP: bearer token checked, then a fresh stateless server per request bound to that user.
- Agent: history and chat restrictions saved per user. It asks the model, runs tool calls through MCP, and blocks place_order. Code places orders only after the user's reply to a preview.
- Confirmation: random ID, 5 minutes, tied to user and cart hash, marked used inside a row-locked transaction.
- Untrusted text: descriptions are left out of MCP results; safety checks never read them.
- Trade-offs: stateless MCP (simple, no server push); polling instead of SSE; no chat streaming; straight-line ETA; token in browser localStorage (simple, but exposed if a script is ever injected).

Database schema: apps/server/prisma/schema.prisma. MCP setup and tool schemas: docs/MCP.md.
