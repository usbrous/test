# Bulk Email System

Campaign management and bulk email sending system built with Next.js, Express, BullMQ, AWS SES, and PostgreSQL.

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────┐     ┌─────────┐
│   Next.js   │────▶│  Express    │────▶│  Redis  │────▶│  Worker │
│  Frontend   │     │  Backend    │     │ (BullMQ)│     │  (SES)  │
└─────────────┘     └─────────────┘     └─────────┘     └─────────┘
                          │                                    │
                          ▼                                    ▼
                    ┌─────────────┐                    ┌─────────────┐
                    │ PostgreSQL  │                    │   AWS SES   │
                    └─────────────┘                    └─────────────┘
```

## Quick Start (Development)

```bash
# Install dependencies
pnpm install

# Set up environment
cp .env.example .env
# Edit .env with your values

# Start database + redis
docker compose up postgres redis -d

# Run database migrations
pnpm db:migrate

# Start all services
pnpm dev:backend   # API on :4000
pnpm dev:frontend  # UI on :3000
pnpm dev:worker    # BullMQ consumer
```

## Production Deployment (Docker)

```bash
# Configure environment
cp .env.example .env
# Edit .env — set strong JWT_SECRET, ADMIN_PASSWORD, AWS credentials, CORS_ORIGIN

# Build and start all services
docker compose up --build -d

# Run database migrations
docker compose exec backend npx prisma migrate deploy

# Check health
curl http://localhost:4000/health
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✓ | PostgreSQL connection string |
| `REDIS_HOST` | ✓ | Redis hostname |
| `JWT_SECRET` | ✓ | Secret for auth tokens (use random 32+ char string) |
| `ADMIN_EMAIL` | | Admin login email |
| `ADMIN_PASSWORD` | | Admin login password |
| `AWS_REGION` | | AWS region (default: us-east-1) |
| `AWS_ACCESS_KEY_ID` | | AWS credentials (for SES in production) |
| `AWS_SECRET_ACCESS_KEY` | | AWS credentials |
| `CORS_ORIGIN` | | Allowed frontend origin |
| `SENDERS` | | Comma-separated verified SES sender emails |
| `NEXT_PUBLIC_API_URL` | | Backend URL for frontend |

## Project Structure

```
├── frontend/       Next.js 14 app (dashboard, upload, compose, login)
├── backend/        Express API (campaigns, upload, senders, webhooks)
├── worker/         BullMQ consumer (sends emails via SES)
├── infra/          AWS CDK stack (SQS, RDS, S3, SNS)
```

## Features

- CSV upload with email validation
- Campaign creation with HTML editor
- Auth with JWT (admin credentials via env)
- Async email sending via BullMQ + worker
- Retry with exponential backoff (3 max attempts)
- Idempotent send tracking (no duplicate emails)
- Dashboard with campaign status and counts
- SES event ingestion (bounces, complaints) via SNS webhook
- Health check endpoint
- Rate limiting, helmet security headers, CORS
- Graceful shutdown for all services
- Multi-stage Docker builds

## AWS Infrastructure (Optional)

```bash
cd infra
pnpm install
pnpm cdk bootstrap   # first time only
pnpm cdk deploy
```

This provisions VPC, RDS, SQS (with DLQ), S3, and SNS for SES events.
