# Payment Processing System

A backend system that simulates real-world payment gateway behavior, demonstrating strong backend fundamentals, system design thinking, and the ability to handle edge cases in distributed systems.

## Features

| Feature | Description |
|---------|-------------|
| **Payment Lifecycle** | Full state machine — `PENDING → PROCESSING → SUCCESS / FAILED` |
| **Retry with Exponential Backoff** | Configurable retry attempts with jittered exponential delays |
| **Idempotency** | `Idempotency-Key` header prevents duplicate payment creation |
| **Concurrency Control** | Per-payment mutex + optimistic locking (version column) |
| **Gateway Simulation** | Configurable random success, failure, delays, and timeouts |
| **Webhook Handling** | Handles early, duplicate, and conflicting callbacks gracefully |
| **Circuit Breaker** | Protects against cascading failures from a down gateway |
| **Rate Limiting** | Per-IP rate limiter with configurable window and cap |
| **Audit Trail** | Every state transition is logged in a `payment_events` table |
| **API Documentation** | Auto-generated Swagger UI at `/api-docs` |

## Tech Stack

- **Runtime:** Node.js 18+
- **Framework:** Express.js
- **Database:** SQLite (via sql.js — zero external dependencies)
- **Testing:** Jest + Supertest
- **Logging:** Winston (structured JSON)
- **API Docs:** Swagger / OpenAPI 3.0

## Getting Started

### Prerequisites

- Node.js 18 or later
- npm

### Installation

```bash
git clone <repo-url>
cd backend-assignment
npm install
```

### Configuration

Copy the example environment file and adjust values as needed:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `NODE_ENV` | `development` | Environment |
| `MAX_RETRY_ATTEMPTS` | `3` | Gateway retry attempts |
| `RETRY_BASE_DELAY_MS` | `1000` | Base delay for exponential backoff |
| `GATEWAY_SUCCESS_RATE` | `0.6` | Simulated gateway success probability |
| `GATEWAY_TIMEOUT_MS` | `5000` | Gateway timeout threshold |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limiter window |
| `RATE_LIMIT_MAX_REQUESTS` | `100` | Max requests per window |

### Running the Server

```bash
npm start
```

The server starts at `http://localhost:3000`.  
Swagger docs are available at `http://localhost:3000/api-docs`.

### Running Tests

```bash
npm test
```

With coverage report:

```bash
npm run test:coverage
```

## API Endpoints

### Payments

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/payments` | Create a new payment |
| `GET` | `/api/payments` | List all payments (paginated) |
| `GET` | `/api/payments/:id` | Get a single payment |
| `POST` | `/api/payments/:id/process` | Process a pending payment |
| `GET` | `/api/payments/:id/events` | Get payment event history |

### Webhooks

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/webhooks/payment` | Receive gateway callback |

### System

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
| `GET` | `/api-docs` | Swagger UI |

## Usage Examples

### Create a Payment

```bash
curl -X POST http://localhost:3000/api/payments \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-12345" \
  -d '{"amount": 99.99, "currency": "USD", "description": "Order #12345", "customerEmail": "user@example.com"}'
```

### Process a Payment

```bash
curl -X POST http://localhost:3000/api/payments/<payment-id>/process
```

### Check Payment Status

```bash
curl http://localhost:3000/api/payments/<payment-id>
```

### View Event History

```bash
curl http://localhost:3000/api/payments/<payment-id>/events
```

### Simulate a Gateway Webhook

```bash
curl -X POST http://localhost:3000/api/webhooks/payment \
  -H "Content-Type: application/json" \
  -d '{"paymentId": "<payment-id>", "status": "SUCCESS", "gatewayRef": "GW-12345"}'
```

## Architecture

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Client     │────▶│  Express Router   │────▶│  Middleware      │
│  (cURL/App)  │     │  + Validation     │     │  - Idempotency  │
└─────────────┘     └──────────────────┘     │  - Rate Limit   │
                            │                 │  - Validation   │
                            ▼                 └─────────────────┘
                    ┌──────────────────┐
                    │   Controllers     │  ← Thin routing layer
                    └──────────────────┘
                            │
                            ▼
                    ┌──────────────────┐     ┌─────────────────┐
                    │   Services        │────▶│  Gateway Sim    │
                    │  - Payment        │     │  (random s/f/t) │
                    │  - Retry          │     └─────────────────┘
                    │  - Webhook        │
                    └──────────────────┘
                            │
                    ┌───────┴────────┐
                    │                │
                    ▼                ▼
            ┌──────────┐    ┌──────────────┐
            │  Models   │    │   Utilities   │
            │  (SQL)    │    │  - Lock       │
            └──────────┘    │  - Circuit Bkr│
                    │        └──────────────┘
                    ▼
            ┌──────────┐
            │  SQLite   │
            │  Database │
            └──────────┘
```

## Database ERD

![ERD Diagram](docs/erd_diagram.png)

### Tables & Relationships

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| **payments** | Core payment records | `id` (PK), `status`, `version` (optimistic lock), `idempotency_key` (UNIQUE) |
| **payment_events** | Append-only audit trail | `payment_id` (FK → payments), `event_type`, `old_status` → `new_status` |
| **idempotency_keys** | Cached responses for duplicate prevention | `key` (PK), `payment_id` (FK → payments), `response` (JSON) |

**Relationships:**
- `payments` → `payment_events` — **One-to-Many** (each payment has 1+ events)
- `payments` → `idempotency_keys` — **One-to-Zero-or-One** (only if client sent an Idempotency-Key header)

## Payment State Machine

![State Machine](docs/state_machine.png)

## Postman Collection

Import the included Postman collection to test all endpoints interactively:

```
Payment_Processing_System.postman_collection.json
```

**How to import:**
1. Open Postman → **Import** → drag the JSON file
2. The `{{baseUrl}}` variable defaults to `http://localhost:3000`
3. Run **"Create Payment"** first — it auto-stores the `paymentId` for subsequent requests
4. Run the collection in order, or use Postman's **Collection Runner** to execute all requests at once

**What's included:**
- 14 requests covering every endpoint
- Pre-built **test scripts** with assertions (green = pass, red = fail)
- **Sample responses** for every request (success + error cases)
- Organised into 4 folders: Health, Payments, Webhooks, Error Cases

## Design Decisions

### Why SQLite?
Zero-config, single-file database that keeps the project portable and easy to evaluate. No Docker, no external services — just `npm install && npm start`.

### Why In-Memory Locks?
For a single-process application, an in-memory mutex is simpler and faster than pulling in Redis. The code is structured so swapping in a distributed lock later would be a one-file change.

### Why Optimistic Locking?
The `version` column on the payments table ensures that concurrent updates don't silently overwrite each other. If two processes try to update the same payment simultaneously, the second one gets a clear conflict error.

### Why a Circuit Breaker?
When the simulated gateway starts failing, the circuit breaker stops sending requests for a cool-down period. This prevents wasting resources and gives the "gateway" time to recover.

### Why Non-Retryable vs Retryable Errors?
Explicit gateway declines are marked `nonRetryable` and skip further retry attempts. Only transient failures (timeouts, network errors) trigger the exponential backoff retry loop. This avoids pointlessly repeating a request that will always be rejected.

## Project Structure

```
src/
├── app.js                      # Express app setup
├── server.js                   # Entry point
├── config/index.js             # Centralised configuration
├── controllers/
│   ├── paymentController.js    # Payment route handlers
│   └── webhookController.js    # Webhook route handler
├── services/
│   ├── paymentService.js       # Core payment orchestration
│   ├── retryService.js         # Retry logic with exponential backoff
│   ├── gatewayService.js       # External gateway simulator
│   └── webhookService.js       # Webhook processing logic
├── models/
│   └── paymentModel.js         # Database operations
├── middleware/
│   ├── idempotency.js          # Idempotency key middleware
│   ├── rateLimiter.js          # Rate limiting
│   ├── errorHandler.js         # Global error handler
│   └── validator.js            # Request validation
├── utils/
│   ├── logger.js               # Winston logger
│   ├── lock.js                 # In-memory mutex
│   └── circuitBreaker.js       # Circuit breaker pattern
└── database/
    └── connection.js           # SQLite setup
tests/
├── unit/
│   ├── retryService.test.js
│   ├── gatewayService.test.js
│   ├── circuitBreaker.test.js
│   ├── paymentService.test.js
│   └── idempotency.test.js
└── integration/
    ├── paymentFlow.test.js
    └── webhook.test.js
```
