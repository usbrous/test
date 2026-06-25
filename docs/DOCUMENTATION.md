# Bulk Email System — Documentation

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Local Development Setup](#local-development-setup)
  - [Production Deployment](#production-deployment)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Database Schema](#database-schema)
- [Worker & Email Sending](#worker--email-sending)
- [Frontend](#frontend)
- [AWS Infrastructure](#aws-infrastructure)
- [Security](#security)
- [Monitoring & Health Checks](#monitoring--health-checks)
- [Troubleshooting](#troubleshooting)

---

## Overview

A campaign management and bulk email sending system that allows uploading CSV recipient lists, composing HTML email campaigns, and dispatching emails asynchronously via AWS SES. Built with:

- **Frontend**: Next.js 14 (App Router)
- **Backend**: Express.js with TypeScript
- **Queue**: BullMQ (Redis-backed)
- **Worker**: Standalone Node.js process consuming BullMQ jobs
- **Database**: PostgreSQL via Prisma ORM
- **Email Provider**: AWS SES
- **Infrastructure**: AWS CDK (optional)

---

## Architecture

```
┌─────────────────┐         ┌──────────────────┐         ┌──────────────┐
│   Next.js UI    │────────▶│  Express Backend │────────▶│    Redis     │
│   (port 3000)   │         │   (port 4000)    │         │   (BullMQ)   │
└─────────────────┘         └──────────────────┘         └──────────────┘
                                     │                           │
                                     ▼                           ▼
                            ┌──────────────────┐        ┌──────────────┐
                            │   PostgreSQL     │        │    Worker    │
                            │   (Prisma ORM)   │        │  (SES Send)  │
                            └──────────────────┘        └──────────────┘
                                                                │
                                                                ▼
                                                        ┌──────────────┐
                                                        │   AWS SES    │
                                                        └──────────────┘
                                                                │
                                                                ▼
                                                        ┌──────────────┐
                                                        │  SNS → POST  │
                                                        │  /api/webhooks/ses
                                                        └──────────────┘
```

### Data Flow

1. Admin logs in → receives JWT token
2. Admin uploads CSV → backend parses & stores recipients in PostgreSQL
3. Admin composes campaign → backend creates campaign record, enqueues jobs to Redis
4. Worker picks up jobs → sends emails via SES (or logs in dev mode)
5. Worker updates `SendLog` and campaign counters after each send
6. SES publishes bounce/complaint events → SNS → webhook endpoint → stored as `SesEvent`

---

## Project Structure

```
├── frontend/                 Next.js 14 application
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx          Dashboard (campaign list)
│   │   │   ├── login/page.tsx    Login page
│   │   │   ├── upload/page.tsx   CSV upload page
│   │   │   ├── compose/page.tsx  Campaign composer (HTML editor)
│   │   │   └── layout.tsx        Root layout with nav
│   │   └── lib/
│   │       └── api.ts            Axios client with auth interceptor
│   ├── Dockerfile
│   ├── next.config.js
│   └── package.json
│
├── backend/                  Express API server
│   ├── src/
│   │   ├── index.ts              App entry (helmet, cors, rate limit, logging, shutdown)
│   │   ├── routes/
│   │   │   ├── auth.ts           POST /api/auth/login
│   │   │   ├── upload.ts         POST /api/upload (CSV multipart)
│   │   │   ├── campaigns.ts      GET/POST /api/campaigns
│   │   │   ├── senders.ts        GET /api/senders
│   │   │   └── webhooks.ts       POST /api/webhooks/ses (SNS events)
│   │   └── lib/
│   │       ├── auth.ts           JWT sign/verify, auth middleware
│   │       ├── env.ts            Environment validation
│   │       ├── prisma.ts         Prisma client singleton
│   │       ├── queue.ts          BullMQ queue + enqueueEmails()
│   │       └── sqs.ts            SQS alternative (unused with BullMQ)
│   ├── prisma/
│   │   └── schema.prisma         Database schema
│   ├── Dockerfile
│   └── package.json
│
├── worker/                   BullMQ consumer
│   ├── src/
│   │   └── index.ts              SES sending logic + graceful shutdown
│   ├── prisma/                   Shared schema (copy of backend/prisma)
│   ├── Dockerfile
│   └── package.json
│
├── infra/                    AWS CDK stack
│   ├── lib/
│   │   └── bulk-email-stack.ts   VPC, RDS, SQS, S3, SNS
│   └── bin/app.ts
│
├── docker-compose.yml        Full-stack orchestration
├── .env.example              Environment variable template
├── .dockerignore
├── .gitignore
├── pnpm-workspace.yaml
└── package.json              Root workspace scripts
```

---

## Getting Started

### Prerequisites

- Node.js ≥ 20
- pnpm ≥ 9
- Docker & Docker Compose
- AWS account with SES access (for production sending)

### Local Development Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd bulk-email-system
pnpm install

# 2. Configure environment
cp .env.example .env
# Edit .env — defaults work for local dev

# 3. Start infrastructure
docker compose up postgres redis -d

# 4. Run database migrations
pnpm db:migrate

# 5. Start all services (in separate terminals)
pnpm dev:backend    # http://localhost:4000
pnpm dev:frontend   # http://localhost:3000
pnpm dev:worker     # BullMQ consumer (logs emails in dev)
```

In development mode (`NODE_ENV != production`), the worker logs emails to stdout instead of calling SES.

### Production Deployment

```bash
# 1. Configure environment
cp .env.example .env
# Edit .env with production values:
#   - JWT_SECRET: random 32+ character string
#   - ADMIN_PASSWORD: strong password
#   - AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY: SES-enabled IAM user
#   - CORS_ORIGIN: your frontend domain (e.g., https://app.example.com)
#   - SENDERS: comma-separated verified SES sender emails
#   - NEXT_PUBLIC_API_URL: public backend URL

# 2. Build and start
docker compose up --build -d

# 3. Run migrations
docker compose exec backend npx prisma migrate deploy

# 4. Verify
curl http://localhost:4000/health
# → {"status":"ok","uptime":...}
```

#### Scaling

- **Worker**: Scale horizontally by adding replicas — each processes jobs independently
  ```bash
  docker compose up --scale worker=3 -d
  ```
- **Backend**: Stateless — can be load-balanced behind nginx/ALB
- **Redis**: Consider Redis Cluster or ElastiCache for high availability

---

## Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | | `development` | `production` enables SES sending, hides error details |
| `PORT` | | `4000` | Backend server port |
| `DATABASE_URL` | ✓ | — | PostgreSQL connection string |
| `REDIS_HOST` | ✓ | — | Redis hostname |
| `REDIS_PORT` | | `6379` | Redis port |
| `JWT_SECRET` | ✓ | — | HMAC-SHA256 signing key for JWT tokens |
| `ADMIN_EMAIL` | | `admin@example.com` | Admin login email |
| `ADMIN_PASSWORD` | | `change-me` | Admin login password |
| `AWS_REGION` | | `us-east-1` | AWS region for SES |
| `AWS_ACCESS_KEY_ID` | | — | AWS IAM credentials (needed for production SES) |
| `AWS_SECRET_ACCESS_KEY` | | — | AWS IAM credentials |
| `SENDERS` | | `test@example.com` | Comma-separated verified SES sender emails |
| `CORS_ORIGIN` | | `http://localhost:3000` | Allowed frontend origin for CORS |
| `NEXT_PUBLIC_API_URL` | | `http://localhost:4000` | Backend URL (baked into frontend at build time) |
| `UPLOADS_DIR` | | `./uploads` | Local directory for storing CSV files |
| `SQS_QUEUE_URL` | | — | (Optional) If using SQS instead of BullMQ |
| `S3_BUCKET_NAME` | | — | (Optional) If using S3 for CSV storage |
| `DB_USER` | | `user` | PostgreSQL user (docker-compose) |
| `DB_PASSWORD` | | `password` | PostgreSQL password (docker-compose) |

### Startup Validation

The backend validates that `DATABASE_URL`, `JWT_SECRET`, and `REDIS_HOST` are set. If any are missing, the process exits immediately with an error message.

---

## API Reference

All authenticated endpoints require the header:
```
Authorization: Bearer <token>
```

### Authentication

#### `POST /api/auth/login`

Login with admin credentials.

**Request Body:**
```json
{
  "email": "admin@example.com",
  "password": "your-password"
}
```

**Response (200):**
```json
{
  "token": "eyJ..."
}
```

**Response (401):**
```json
{
  "error": "Invalid credentials"
}
```

Token expires after 24 hours.

---

### Upload

#### `POST /api/upload` 🔒

Upload a CSV file with recipient emails.

**Request:** `multipart/form-data` with field `file` (max 10MB)

**CSV Format:**
```csv
email,name,company
john@example.com,John Doe,Acme
jane@example.com,Jane Smith,Corp
```

The `email` column is required. All other columns are stored as JSON in the `fields` column.

**Response (200):**
```json
{
  "id": "clx1234567890",
  "rowCount": 150,
  "invalidCount": 3,
  "invalid": ["bad-email", "also@bad", "nope"]
}
```

**Errors:**
- `400` — No file provided, or no valid emails found
- `500` — Server error

---

### Campaigns

#### `GET /api/campaigns` 🔒

List all campaigns, ordered by creation date (newest first).

**Response (200):**
```json
[
  {
    "id": "clx...",
    "name": "Welcome Campaign",
    "sender": "hello@example.com",
    "subject": "Welcome!",
    "body": "<h1>Hello</h1>",
    "status": "COMPLETED",
    "totalRecipients": 500,
    "sentCount": 498,
    "failedCount": 2,
    "uploadId": "clx...",
    "createdAt": "2026-06-25T10:00:00.000Z",
    "updatedAt": "2026-06-25T10:05:00.000Z"
  }
]
```

#### `POST /api/campaigns` 🔒

Create a campaign and immediately queue emails for sending.

**Request Body:**
```json
{
  "name": "June Newsletter",
  "sender": "news@example.com",
  "subject": "Our June Update",
  "body": "<h1>Hello {{name}}</h1><p>News content...</p>",
  "uploadId": "clx1234567890"
}
```

All fields are required. The `body` is sanitized with `sanitize-html` before storage.

**Response (200):** Campaign object with `status: "QUEUED"`

**Errors:**
- `400` — Missing fields or no recipients for the given `uploadId`

---

### Senders

#### `GET /api/senders` 🔒

Returns the list of available sender email addresses (from `SENDERS` env var).

**Response (200):**
```json
{
  "senders": ["hello@example.com", "news@example.com"]
}
```

---

### Webhooks

#### `POST /api/webhooks/ses`

Receives SES event notifications via AWS SNS. No authentication required (public endpoint).

Handles:
- **SubscriptionConfirmation**: Logs the subscribe URL (must be confirmed manually or via auto-confirm)
- **Notification**: Parses SES event, stores as `SesEvent`, increments `failedCount` on bounces

Expected payload: Raw SNS JSON message (content-type agnostic).

---

### Health Check

#### `GET /health`

**Response (200):**
```json
{
  "status": "ok",
  "uptime": 3600.5
}
```

---

## Database Schema

### Models

#### Upload
| Field | Type | Description |
|-------|------|-------------|
| id | String (CUID) | Primary key |
| filename | String | Original CSV filename |
| rowCount | Int | Number of valid recipients parsed |
| createdAt | DateTime | Upload timestamp |

#### Recipient
| Field | Type | Description |
|-------|------|-------------|
| id | String (CUID) | Primary key |
| email | String | Recipient email address |
| fields | JSON | All CSV columns as key-value pairs |
| uploadId | String | FK → Upload |

#### Campaign
| Field | Type | Description |
|-------|------|-------------|
| id | String (CUID) | Primary key |
| name | String | Campaign name |
| sender | String | From email address |
| subject | String | Email subject line |
| body | String | HTML email body (sanitized) |
| status | String | DRAFT, QUEUED, PROCESSING, COMPLETED, FAILED |
| totalRecipients | Int | Total recipients in this campaign |
| sentCount | Int | Successfully sent count |
| failedCount | Int | Permanently failed count |
| uploadId | String | FK → Upload |
| createdAt | DateTime | Creation time |
| updatedAt | DateTime | Last update time |

#### SendLog
| Field | Type | Description |
|-------|------|-------------|
| id | String (CUID) | Primary key |
| campaignId | String | FK → Campaign |
| recipientId | String | FK → Recipient |
| status | String | SENT, FAILED, RETRY |
| attempts | Int | Number of send attempts |
| error | String? | Error message if failed |
| sentAt | DateTime | Timestamp |

Unique constraint on `(campaignId, recipientId)` ensures idempotent sending.

#### SesEvent
| Field | Type | Description |
|-------|------|-------------|
| id | String (CUID) | Primary key |
| campaignId | String | FK → Campaign |
| messageId | String | SES message ID |
| eventType | String | send, delivery, bounce, complaint, reject, etc. |
| payload | JSON | Full SES event payload |
| timestamp | DateTime | Event time |

### Running Migrations

```bash
# Development (creates migration files)
pnpm db:migrate

# Production (applies pending migrations)
pnpm db:deploy
# or in Docker:
docker compose exec backend npx prisma migrate deploy
```

---

## Worker & Email Sending

The worker is a standalone process that consumes BullMQ jobs from the `email-jobs` queue.

### Behavior

1. Picks up job containing `{ campaignId, recipientId }`
2. Checks campaign status — transitions from QUEUED → PROCESSING on first job
3. **Idempotency check**: If a `SendLog` with status `SENT` exists, skips
4. Sends email via SES (production) or logs to stdout (development)
5. Records result in `SendLog`
6. Updates campaign counters (`sentCount` / `failedCount`)
7. When `sentCount + failedCount >= totalRecipients`, marks campaign COMPLETED or FAILED

### Retry Logic

- Max 3 attempts per recipient
- On transient failure: throws error → BullMQ retries with backoff
- On 3rd failure: marks as FAILED permanently, increments `failedCount`

### Concurrency

Worker processes 5 jobs concurrently (configurable via `concurrency` option).

### Graceful Shutdown

On SIGTERM/SIGINT:
1. Stops accepting new jobs
2. Waits for in-progress jobs to complete
3. Disconnects from database
4. Exits cleanly

---

## Frontend

Next.js 14 App Router application with 4 pages:

| Route | Description |
|-------|-------------|
| `/` | Dashboard — lists all campaigns with status/counts |
| `/login` | Login form — stores JWT in localStorage |
| `/upload` | CSV file upload with validation feedback |
| `/compose` | Campaign composer with rich text editor (Quill) |

### Auth Flow

- Login → stores token in `localStorage`
- All API calls use the centralized `api.ts` Axios instance
- Automatically attaches `Authorization: Bearer <token>` header
- On 401 response → clears token, redirects to `/login`

### Build-time Configuration

`NEXT_PUBLIC_API_URL` is baked in at build time. In Docker, pass it as a build arg:
```yaml
build:
  args:
    NEXT_PUBLIC_API_URL: https://api.example.com
```

---

## AWS Infrastructure

The `infra/` directory contains an AWS CDK stack that provisions:

| Resource | Purpose |
|----------|---------|
| VPC | 2 AZs, 1 NAT gateway |
| RDS PostgreSQL 15 | Database (t3.micro) |
| S3 Bucket | CSV upload storage |
| SQS Queue + DLQ | Email job queue (alternative to BullMQ) |
| SNS Topic | SES event notifications |

### Deploying

```bash
cd infra
pnpm install
pnpm cdk bootstrap   # first time only
pnpm cdk deploy
```

### Outputs

After deploy, the stack outputs:
- `BucketName` — S3 bucket for uploads
- `QueueUrl` — SQS queue URL
- `DbEndpoint` — RDS endpoint
- `SesEventsTopicArn` — SNS topic for SES events

### Connecting SES Events to the Webhook

1. In AWS SES console, configure a Configuration Set
2. Add an SNS destination for bounce/complaint events pointing to the `SesEventsTopicArn`
3. Create an SNS HTTP subscription pointing to `https://your-api.com/api/webhooks/ses`
4. Confirm the subscription (check backend logs for the SubscribeURL)

---

## Security

### Measures Implemented

| Feature | Implementation |
|---------|---------------|
| Security Headers | `helmet` middleware (X-Frame-Options, CSP, HSTS, etc.) |
| CORS | Restricted to `CORS_ORIGIN` env var |
| Rate Limiting | 100 requests per 15 minutes per IP |
| Authentication | HMAC-SHA256 JWT with 24h expiry |
| Input Sanitization | HTML body sanitized with `sanitize-html` |
| File Upload Limits | Max 10MB per file |
| JSON Body Limit | Max 1MB |
| Error Masking | Production hides internal error details |
| Non-root Container | Dockerfiles use `USER node` |
| Graceful Shutdown | Clean resource cleanup on SIGTERM |

### Production Checklist

- [ ] Set `JWT_SECRET` to a cryptographically random 32+ character string
- [ ] Set a strong `ADMIN_PASSWORD`
- [ ] Set `CORS_ORIGIN` to your exact frontend domain
- [ ] Set `NODE_ENV=production` for all services
- [ ] Use IAM roles instead of access keys when running on AWS
- [ ] Enable SSL/TLS termination at load balancer
- [ ] Remove port exposure for postgres/redis in docker-compose (internal only)
- [ ] Set up SES sending limits and monitor reputation
- [ ] Verify all sender emails/domains in SES

---

## Monitoring & Health Checks

### Health Endpoint

```bash
curl http://localhost:4000/health
```

Returns `200 OK` with uptime. Use this for:
- Load balancer health checks
- Docker HEALTHCHECK
- Uptime monitoring (Pingdom, UptimeRobot, etc.)

### Logging

All requests are logged with format:
```
POST /api/campaigns 200 45ms
GET /health 200 1ms
```

Worker logs:
```
Worker ready, processing email jobs...
[DEV SEND] To: user@example.com | Subject: Hello
Job cxl123 failed: SES rate exceeded
```

### Key Metrics to Monitor

- Campaign completion rate (`sentCount / totalRecipients`)
- Failed email count per campaign
- BullMQ queue depth (pending jobs in Redis)
- SES bounce/complaint rates (via SesEvent table)
- API response times (from request logs)
- Worker throughput (jobs processed/minute)

---

## Troubleshooting

### Common Issues

**Backend won't start: "Missing required env var"**
- Ensure `.env` file exists with `DATABASE_URL`, `JWT_SECRET`, and `REDIS_HOST`

**Worker connects but no emails send**
- Check Redis is accessible from the worker container
- Verify campaign status is `QUEUED` in the database
- Check worker logs for errors

**Emails not arriving in production**
- Verify SES sender email/domain is verified
- Check SES sending quota (sandbox allows only to verified addresses)
- Check `SendLog` table for error messages
- Ensure `NODE_ENV=production` is set on the worker

**CSV upload returns "No valid email addresses found"**
- Ensure CSV has a column header named exactly `email`
- Check email format is valid

**Frontend 401 errors on every request**
- Token may be expired (24h lifetime) — re-login
- Verify `CORS_ORIGIN` matches the frontend URL exactly
- Check that `NEXT_PUBLIC_API_URL` points to the correct backend

**Database connection errors in Docker**
- Ensure postgres healthcheck passes before backend starts
- Check `DATABASE_URL` uses the Docker service name (`postgres`) not `localhost`

### Useful Commands

```bash
# View logs
docker compose logs -f backend
docker compose logs -f worker

# Reset database
docker compose exec backend npx prisma migrate reset

# Check queue status (connect to Redis)
docker compose exec redis redis-cli
> KEYS bull:*
> LLEN bull:email-jobs:wait

# Inspect a campaign
docker compose exec backend npx prisma studio
```
