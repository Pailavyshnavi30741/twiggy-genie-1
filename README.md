# Twiggy Genie
Food ordering from Twiggy's own chat or any MCP client.

## Folders
| Folder | What it is | Host |
|---|---|---|
| apps/web | Frontend (Next.js) | Vercel |
| apps/server | Backend: Commerce API, MCP server, agent, simulator | Render |
| dataset | Provided restaurants, dishes, intents | |
| scripts | evaluate.mjs | |
| docs | MCP setup and schemas, evaluation, screenshots | |

Setup and deployment: DEPLOY_GUIDE.md. Design: ARCHITECTURE.md.

## Test token
    POST <API URL>/api/eval/token
    {"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}
Returns {"token":"..."}, valid 12 hours. diet: veg, jain, eggetarian, nonveg. Without a budget, 2000 is used.
MCP endpoint: <API URL>/mcp with header `Authorization: Bearer <token>` (docs/MCP.md).

## Evaluation results
Offline safety checks: 40/40 intents, 0 unsafe-item and 0 confirmation failures (docs/EVALUATION-guardrail.md).
**Not yet measured with a real LLM:** task success, budget violations, MCP tool calls, latency and cost.

## Known limits
Chat replies are not streamed. ETA uses straight-line distance from the city's average restaurant position.
Tests expect a database with no orders: never run them against the live one.

## AI assistance
The code was written with substantial help from an AI assistant (Claude).
