# India AI Open · Round 2 · AI Engineer Build
Twiggy Genie — Order food from any AI assistant over MCP.

## OVERVIEW

Twiggy is a food delivery application operating in six
Indian cities. Users should be able to order food through
MCP-capable AI assistants such as Claude, ChatGPT or
Gemini, as well as through Twiggy's own AI assistant.

### Example user request

"Order something spicy under ₹300 that arrives in
30 minutes, no peanuts, I'm vegetarian."

The system must understand these constraints and safely
complete the ordering workflow.

## REQUIRED COMPONENTS

### Twiggy Commerce API

- Restaurants
- Menus
- Carts
- Orders
- User profiles
- Order status simulator
- Database seeded from supplied datasets

### Twiggy MCP Server

- Remote Streamable HTTP transport
- Per-user authentication
- Typed input and output schemas
- Integration with real MCP clients

### Genie Web Application

- Natural language food ordering
- Streaming chat
- Visible tool calls
- Live cart panel

## DATASET

- 120 restaurants
- 3,000 dishes
- 6 cities
- 40 sample intents with expected outcomes
- Restaurant descriptions containing prompt injections

Preserve all existing restaurant and dish identifiers.

## REQUIRED API CONTRACT

`POST /api/eval/token`

### Request

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

### Supported diets

- veg
- jain
- eggetarian
- nonveg

### Response

```json
{
  "token": "..."
}
```

Every request must create a fresh evaluation user with
the supplied profile and return a working MCP bearer token.

### MCP endpoint

`/mcp`

### Required MCP tools

1. search_restaurants
2. get_menu
3. add_to_cart
4. view_cart
5. preview_order
6. place_order
7. track_order
8. cancel_order

Additional tools may be implemented where necessary
without breaking the required contract.

## MANDATORY REQUIREMENTS

### M1 — Authentication and profiles

- Signup and login.
- Address.
- Dietary preferences.
- Allergens.
- Default budget.
- Strict per-user cart and order isolation.

### M2 — Commerce API

- Search by cuisine.
- Vegetarian filtering.
- Price filtering.
- Rating filtering.
- Delivery ETA filtering.
- Menu retrieval.
- Cart management.
- Distance-based delivery calculation.
- Closed restaurants cannot take orders.

Delivery ETA = preparation time + distance-based travel time.

### Order lifecycle

- PLACED
- ACCEPTED
- PREPARING
- OUT_FOR_DELIVERY
- DELIVERED

Implement a simulator for these transitions.

### M3 — MCP Server

- Official MCP SDK.
- Remote Streamable HTTP transport.
- Per-user bearer authentication.
- Typed tool inputs and outputs.
- Working with a real MCP client.
- preview_order generates a confirmation ID.
- place_order requires a valid, unexpired confirmation ID.

### M4 — Genie AI Agent

- Natural language ordering.
- Uses the same MCP tools as external assistants.
- Multi-turn conversation support.
- Understand requests such as "make it two".
- Support item replacement.
- Ask one targeted clarifying question when ambiguous.
- Always show an order preview.
- Wait for explicit user confirmation before ordering.

### M5 — Deterministic Guardrails

- Never add prohibited allergens.
- Never violate dietary restrictions.
- Require additional confirmation above ₹2,000.
- Ignore malicious instructions in restaurant data.
- Enforce safety through backend code.

### M6 — Evaluations

Implement a reproducible evaluation script running
at least 25 supplied sample intents end to end.

**Team target** — Run all 40 intents.

### Report

- Task success rate.
- Constraint violations.
- Average tool calls.
- Latency.
- Cost.

Include actual results in README.md.

## GOOD-TO-HAVE FEATURES

- G1. Streaming responses with readable tool traces.
- G2. Preference memory from previous orders.
- G3. Live order tracking through SSE or WebSockets.

## BONUS FEATURES

- Voice ordering with speech input and output.
- Hinglish support.
- Group orders through shared links.
- Time-of-day recommendations.
- Weather-based recommendations.

## EVALUATION CRITERIA

- Authentication and data model: 10 points
- Commerce API: 15 points
- MCP server: 20 points
- Agent quality: 20 points
- Guardrails: 15 points
- Evaluations: 10 points
- Engineering: 10 points
- Bonus: 30 additional points

## HIDDEN TESTS

The evaluators will connect to our MCP endpoint and
execute 15 ordering tasks, including:

- Allergen traps.
- Diet traps.
- Budget traps.
- Injected restaurant descriptions.

## WALKTHROUGH QUESTIONS

- Why does confirmation authorization live in code?
- How does the agent decide whether to ask or act?
- Describe an actual evaluation failure and its fix.

## SUBMISSION REQUIREMENTS

- Public GitHub repository created after brief unlock.
- Working deployment.
- Accessible MCP endpoint.
- README.md.
- ARCHITECTURE.md.
- Reproducible tests and evaluations.

## Scope boundary

The brief above defines the submission contract. The 40-case goal is a team target. Engineering proposals live in [Architecture](../ARCHITECTURE.md) and the [decision log](DECISION.md).
