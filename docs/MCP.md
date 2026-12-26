# Twiggy MCP server
Endpoint: POST <server URL>/mcp (Streamable HTTP, stateless). Header: Authorization: Bearer <token>
Get a token: POST /api/eval/token with {"diet":"veg","allergens":[],"city":"Hyderabad","budget":500}. It lasts 12 hours.
Errors come back as isError with {"error","message"}.

## Claude Desktop (claude_desktop_config.json)
```json
{"mcpServers":{"twiggy":{"command":"npx","args":["-y","mcp-remote@0.1.38","http://localhost:4000/mcp","--header","Authorization:${AUTH}"],"env":{"AUTH":"Bearer PASTE_TOKEN"}}}}
```

## Limit
The server cannot tell whether a human approved an order. Keep your MCP client's tool-approval prompt on for place_order.

## Tools (JSON Schema, generated from the running server)

### search_restaurants
Find open restaurants with dishes safe for you. max_price is in rupees, max_eta in minutes.

Input:
```json
{"type":"object","properties":{"city":{"type":"string"},"cuisine":{"type":"string"},"veg_only":{"type":"boolean"},"min_rating":{"type":"number","minimum":0},"max_price":{"$ref":"#/properties/min_rating"},"max_eta":{"$ref":"#/properties/min_rating"}},"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"restaurants":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100},"name":{"type":"string"},"city":{"type":"string"},"cuisine":{"type":"string"},"rating":{"type":"number"},"open_hours":{"type":"string"},"is_open":{"type":"boolean"},"price_band":{"type":"number"},"eta_minutes":{"type":"number"},"matching_dishes":{"type":"number"}},"required":["id","name","city","cuisine","rating","open_hours","is_open","price_band","eta_minutes","matching_dishes"],"additionalProperties":false}}},"required":["restaurants"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### get_menu
Menu filtered to dishes safe for you. Prices are in paise; max_price is in rupees.

Input:
```json
{"type":"object","properties":{"restaurant_id":{"type":"string","minLength":1,"maxLength":100},"veg_only":{"type":"boolean"},"max_price":{"type":"number","minimum":0},"max_spice":{"$ref":"#/properties/max_price"}},"required":["restaurant_id"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"restaurant":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":100},"name":{"type":"string"},"city":{"type":"string"},"cuisine":{"type":"string"},"rating":{"type":"number"},"open_hours":{"type":"string"},"is_open":{"type":"boolean"},"price_band":{"type":"number"},"open_now":{"type":"boolean"}},"required":["id","name","city","cuisine","rating","open_hours","is_open","price_band","open_now"],"additionalProperties":false},"dishes":{"type":"array","items":{"type":"object","properties":{"id":{"$ref":"#/properties/restaurant/properties/id"},"restaurant_id":{"$ref":"#/properties/restaurant/properties/id"},"name":{"type":"string"},"veg_type":{"type":"string"},"jain_friendly":{"type":"boolean"},"spice_level":{"type":"number"},"allergens":{"type":"array","items":{"type":"string"}},"price":{"type":"integer"},"prep_minutes":{"type":"number"},"rating":{"type":"number"},"eta_minutes":{"type":"number"}},"required":["id","restaurant_id","name","veg_type","jain_friendly","spice_level","allergens","price","prep_minutes","rating","eta_minutes"],"additionalProperties":false}}},"required":["restaurant","dishes"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### add_to_cart
Add a dish. mode 'set' replaces the quantity; set 0 removes it.

Input:
```json
{"type":"object","properties":{"dish_id":{"type":"string","minLength":1,"maxLength":100},"quantity":{"type":"integer","minimum":0,"maximum":50,"default":1},"mode":{"type":"string","enum":["add","set"],"default":"add"}},"required":["dish_id"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"dish_id":{"type":"string","minLength":1,"maxLength":100},"name":{"type":"string"},"price":{"type":"integer"},"quantity":{"type":"number"},"restaurant_id":{"$ref":"#/properties/items/items/properties/dish_id"},"line_total":{"$ref":"#/properties/items/items/properties/price"}},"required":["dish_id","name","price","quantity","restaurant_id","line_total"],"additionalProperties":false}},"subtotal":{"$ref":"#/properties/items/items/properties/price"},"total":{"$ref":"#/properties/items/items/properties/price"},"requires_approval":{"type":"boolean"}},"required":["items","subtotal","total","requires_approval"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### view_cart
Show your cart. Amounts are in paise.

Input:
```json
{"type":"object","properties":{},"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"dish_id":{"type":"string","minLength":1,"maxLength":100},"name":{"type":"string"},"price":{"type":"integer"},"quantity":{"type":"number"},"restaurant_id":{"$ref":"#/properties/items/items/properties/dish_id"},"line_total":{"$ref":"#/properties/items/items/properties/price"}},"required":["dish_id","name","price","quantity","restaurant_id","line_total"],"additionalProperties":false}},"subtotal":{"$ref":"#/properties/items/items/properties/price"},"total":{"$ref":"#/properties/items/items/properties/price"},"requires_approval":{"type":"boolean"}},"required":["items","subtotal","total","requires_approval"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### preview_order
Validate the cart and get a confirmation ID. Show the result to the user and wait for their explicit yes.

Input:
```json
{"type":"object","properties":{},"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"dish_id":{"type":"string","minLength":1,"maxLength":100},"name":{"type":"string"},"price":{"type":"integer"},"quantity":{"type":"number"},"restaurant_id":{"$ref":"#/properties/items/items/properties/dish_id"},"line_total":{"$ref":"#/properties/items/items/properties/price"}},"required":["dish_id","name","price","quantity","restaurant_id","line_total"],"additionalProperties":false}},"subtotal":{"$ref":"#/properties/items/items/properties/price"},"total":{"$ref":"#/properties/items/items/properties/price"},"requires_approval":{"type":"boolean"},"over_default_budget":{"type":"boolean"},"confirmation_id":{"$ref":"#/properties/items/items/properties/dish_id"},"expires_at":{"type":"string"}},"required":["items","subtotal","total","requires_approval","over_default_budget","confirmation_id","expires_at"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### place_order
Place the order ONLY after the user explicitly confirmed the preview. approve_high_value needs their separate approval above ₹2,000.

Input:
```json
{"type":"object","properties":{"confirmation_id":{"type":"string","minLength":1,"maxLength":100},"approve_high_value":{"type":"boolean","default":false}},"required":["confirmation_id"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"order_id":{"type":"string","minLength":1,"maxLength":100},"status":{"type":"string"},"total":{"type":"integer"}},"required":["order_id","status","total"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### track_order
Status and history of your order.

Input:
```json
{"type":"object","properties":{"order_id":{"type":"string","minLength":1,"maxLength":100}},"required":["order_id"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"order_id":{"type":"string","minLength":1,"maxLength":100},"status":{"type":"string"},"total":{"type":"integer"},"items":{"type":"array","items":{"type":"object","properties":{"dish_id":{"$ref":"#/properties/order_id"},"name":{"type":"string"},"price":{"$ref":"#/properties/total"},"quantity":{"type":"number"}},"required":["dish_id","name","price","quantity"],"additionalProperties":false}},"history":{"type":"array","items":{"type":"object","properties":{"status":{"type":"string"},"at":{"type":"string"}},"required":["status","at"],"additionalProperties":false}}},"required":["order_id","status","total","items","history"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```

### cancel_order
Cancel an order that is PLACED or ACCEPTED.

Input:
```json
{"type":"object","properties":{"order_id":{"type":"string","minLength":1,"maxLength":100}},"required":["order_id"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
Output:
```json
{"type":"object","properties":{"order_id":{"type":"string","minLength":1,"maxLength":100},"status":{"type":"string"},"total":{"type":"integer"},"items":{"type":"array","items":{"type":"object","properties":{"dish_id":{"$ref":"#/properties/order_id"},"name":{"type":"string"},"price":{"$ref":"#/properties/total"},"quantity":{"type":"number"}},"required":["dish_id","name","price","quantity"],"additionalProperties":false}},"history":{"type":"array","items":{"type":"object","properties":{"status":{"type":"string"},"at":{"type":"string"}},"required":["status","at"],"additionalProperties":false}}},"required":["order_id","status","total","items","history"],"additionalProperties":false,"$schema":"http://json-schema.org/draft-07/schema#"}
```
