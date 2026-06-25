# Deployment Guide — Bulk Email System

This guide covers two deployment paths:
1. **Local Development** — run everything on your machine
2. **AWS Production** — deploy to AWS with Docker on EC2 + managed services

---

## Table of Contents

- [Prerequisites](#prerequisites)
- [Part 1: Local Development Deployment](#part-1-local-development-deployment)
- [Part 2: AWS Production Deployment](#part-2-aws-production-deployment)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Common (both local and AWS)

- Node.js 20+
- pnpm 9+ (`corepack enable && corepack prepare pnpm@9 --activate`)
- Docker & Docker Compose
- Git

### AWS-specific

- AWS CLI v2 configured (`aws configure`)
- AWS account with IAM user that has these permissions:
  - SES (send emails, manage identities)
  - EC2 (launch instances, security groups)
  - RDS (create instances)
  - S3 (create buckets)
  - SQS (create queues)
  - SNS (create topics)
  - VPC (create VPCs, subnets)
  - CloudFormation (for CDK)
- A domain or verified email in SES
- AWS CDK v2 (`npm install -g aws-cdk`)

---

## Part 1: Local Development Deployment


### Step 2: Environment Configuration

```bash
cp .env.example .env
```

Edit `.env`:

```env
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://user:password@localhost:5432/bulk_email
REDIS_HOST=localhost
REDIS_PORT=6379
UPLOADS_DIR=./uploads
JWT_SECRET=any-random-string-for-dev
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=admin123
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=        # leave empty for local (emails will fail but app works)
AWS_SECRET_ACCESS_KEY=
SENDERS=test@example.com
CORS_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:4000
```

### Step 3: Start Infrastructure (PostgreSQL + Redis)

```bash
docker compose up postgres redis -d
```

Verify they're running:

```bash
docker compose ps
# Both should show "healthy"
```

### Step 4: Run Database Migrations

```bash
pnpm db:migrate
```

This creates all tables (Upload, Recipient, Campaign, SendLog, SesEvent) in your local PostgreSQL.

### Step 5: Start Services

Open 3 terminals:

```bash
# Terminal 1 — Backend API (port 4000)
pnpm dev:backend

# Terminal 2 — Frontend (port 3000)
pnpm dev:frontend

# Terminal 3 — Worker (BullMQ consumer)
pnpm dev:worker
```

### Step 6: Verify

- Frontend: http://localhost:3000
- Backend health: http://localhost:4000/health
- Login with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your `.env`

### Local Docker (Full Stack)

To test the full Docker setup locally:

```bash
docker compose up --build -d
docker compose exec backend npx prisma migrate deploy
```

All services at: Frontend `:3000`, Backend `:4000`.

---

## Part 2: AWS Production Deployment

### Architecture Overview

```
                    ┌──────────────────────────────────────────────┐
                    │                    VPC                        │
                    │                                              │
 Internet ──▶ ALB ─┤──▶ EC2 (Frontend :3000)                     │
                    │──▶ EC2 (Backend :4000 + Worker)              │
                    │                                              │
                    │       ┌─────────┐        ┌──────────────┐   │
                    │       │  Redis  │        │  RDS Postgres │   │
                    │       │(ElastiC)│        │   (t3.micro)  │   │
                    │       └─────────┘        └──────────────┘   │
                    └──────────────────────────────────────────────┘
                                    │
                              ┌─────┴─────┐
                              │  AWS SES  │
                              └───────────┘
```

### Option A: CDK Infrastructure (Managed Services)

This provisions VPC, RDS, S3, SQS, SNS via CloudFormation. You still need compute (EC2/ECS) for the app.

#### Step 1: Deploy CDK Stack

```bash
cd infra
pnpm install

# First time only — bootstrap CDK in your account/region
pnpm cdk bootstrap

# Deploy
pnpm cdk deploy
```

Note the outputs:

```
BulkEmailStack.BucketName = bulk-email-uploads-xxxxx
BulkEmailStack.QueueUrl = https://sqs.us-east-1.amazonaws.com/xxxx/EmailQueue
BulkEmailStack.DbEndpoint = xxxxx.us-east-1.rds.amazonaws.com
BulkEmailStack.SesEventsTopicArn = arn:aws:sns:us-east-1:xxxx:SesEventsTopic
```

#### Step 2: Get RDS Password

The CDK stack creates a secret in AWS Secrets Manager:

```bash
aws secretsmanager list-secrets --region us-east-1 \
  --query "SecretList[?contains(Name, 'Database')].Name"

# Get the password
aws secretsmanager get-secret-value \
  --secret-id <secret-name-from-above> \
  --region us-east-1 \
  --query SecretString --output text
```

### Option B: EC2 with Docker Compose (Simplest Production)

This runs everything on a single EC2 instance using Docker Compose. Good for low-to-medium volume.

#### Step 1: Launch EC2 Instance

- **AMI**: Amazon Linux 2023 or Ubuntu 22.04
- **Instance type**: t3.small (2 vCPU, 2GB) minimum; t3.medium recommended
- **Storage**: 30GB gp3
- **Security Group**:
  - Inbound: 22 (SSH), 80 (HTTP), 443 (HTTPS)
  - Outbound: All traffic

#### Step 2: Install Dependencies on EC2

```bash
# SSH into instance
ssh -i your-key.pem ec2-user@<public-ip>

# Install Docker
sudo dnf update -y
sudo dnf install -y docker git
sudo systemctl start docker
sudo systemctl enable docker
sudo usermod -aG docker ec2-user

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Re-login for docker group
exit
ssh -i your-key.pem ec2-user@<public-ip>
```

#### Step 3: Deploy Application

```bash
git clone <your-repo-url> ~/app
cd ~/app
```

Create production `.env`:

```bash
cat > .env << 'EOF'
NODE_ENV=production
PORT=4000
DB_USER=user
DB_PASSWORD=<strong-password-here>
DATABASE_URL=postgresql://user:<strong-password-here>@postgres:5432/bulk_email
REDIS_HOST=redis
REDIS_PORT=6379
UPLOADS_DIR=./uploads
JWT_SECRET=<generate-with: openssl rand -hex 32>
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=<strong-password-here>
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=<your-key>
AWS_SECRET_ACCESS_KEY=<your-secret>
SQS_QUEUE_URL=<from-cdk-output-if-using-option-a>
S3_BUCKET_NAME=<from-cdk-output-if-using-option-a>
SENDERS=verified-sender@yourdomain.com
CORS_ORIGIN=https://yourdomain.com
NEXT_PUBLIC_API_URL=https://yourdomain.com/api
EOF
```

#### Step 4: Build and Start

```bash
docker compose up --build -d
```

#### Step 5: Run Migrations

```bash
docker compose exec backend npx prisma migrate deploy
```

#### Step 6: Verify

```bash
curl http://localhost:4000/health
# Should return {"status":"ok"} or similar

docker compose logs -f  # watch for errors
```

### Option C: Separate Frontend (S3 + CloudFront) and Backend (EC2/ECS)

For better scalability, serve the frontend statically and the backend as an API.

#### Frontend → S3 + CloudFront

Next.js 14 needs a Node.js server (it's not purely static unless you use `output: 'export'`). Two approaches:

**Approach 1: Export as static (if no SSR features used)**

Add to `next.config.js`:
```js
const nextConfig = {
  reactStrictMode: true,
  output: 'export',
};
```

Then:
```bash
cd frontend
pnpm build   # generates /out directory

# Upload to S3
aws s3 sync out/ s3://your-frontend-bucket/ --delete

# Create CloudFront distribution pointing to the S3 bucket
```

**Approach 2: Keep as Node.js server (recommended)**

Deploy the frontend Docker container to ECS Fargate or a separate EC2 instance behind an ALB.

#### Backend → ECS Fargate

```bash
# Create ECR repository
aws ecr create-repository --repository-name bulk-email-backend --region us-east-1

# Login to ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account-id>.dkr.ecr.us-east-1.amazonaws.com

# Build and push
cd backend
docker build -t bulk-email-backend .
docker tag bulk-email-backend:latest <account-id>.dkr.ecr.us-east-1.amazonaws.com/bulk-email-backend:latest
docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/bulk-email-backend:latest
```

Then create an ECS Fargate service with the pushed image, configure environment variables, and attach to an ALB.

---

### AWS SES Setup

#### Step 1: Verify Sender Identity

```bash
# Verify a single email
aws ses verify-email-identity --email-address sender@yourdomain.com --region us-east-1

# OR verify entire domain (recommended)
aws ses verify-domain-identity --domain yourdomain.com --region us-east-1
# Add the returned TXT record to your DNS
```

#### Step 2: Request Production Access

By default SES is in **sandbox mode** (can only send to verified emails). Request production access:

1. Go to AWS Console → SES → Account Dashboard
2. Click "Request production access"
3. Fill in use case details (transactional email, campaign system)
4. Wait for approval (usually 24h)

#### Step 3: Configure Event Publishing (Bounces/Complaints)

```bash
# Create a configuration set
aws sesv2 create-configuration-set --configuration-set-name bulk-email-events --region us-east-1

# Add SNS destination for bounce/complaint events
aws sesv2 create-configuration-set-event-destination \
  --configuration-set-name bulk-email-events \
  --event-destination-name sns-events \
  --event-destination '{
    "Enabled": true,
    "MatchingEventTypes": ["SEND", "DELIVERY", "BOUNCE", "COMPLAINT"],
    "SnsDestination": {
      "TopicArn": "<SesEventsTopicArn-from-cdk>"
    }
  }' \
  --region us-east-1
```

#### Step 4: Subscribe Backend Webhook to SNS

```bash
aws sns subscribe \
  --topic-arn <SesEventsTopicArn> \
  --protocol https \
  --notification-endpoint https://yourdomain.com/api/webhooks/ses \
  --region us-east-1
```

Your backend's `/webhooks/ses` route will receive bounce/complaint notifications.

---

### Nginx Reverse Proxy (for EC2 deployment)

If running both frontend and backend on one EC2, use Nginx to route:

```bash
sudo dnf install -y nginx   # Amazon Linux 2023
# OR: sudo apt install -y nginx   # Ubuntu
```

Create `/etc/nginx/conf.d/bulk-email.conf`:

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    # Frontend
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Backend API
    location /api/ {
        rewrite ^/api/(.*) /$1 break;
        proxy_pass http://localhost:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 50M;  # for CSV uploads
    }
}
```

```bash
sudo nginx -t && sudo systemctl restart nginx
```

### SSL with Certbot (Let's Encrypt)

```bash
sudo dnf install -y certbot python3-certbot-nginx   # Amazon Linux
# OR: sudo apt install -y certbot python3-certbot-nginx   # Ubuntu

sudo certbot --nginx -d yourdomain.com
# Follow prompts — auto-configures HTTPS in nginx
```

---

### ElastiCache Redis (Production Alternative)

Instead of running Redis in Docker, use ElastiCache for reliability:

1. Create an ElastiCache Redis cluster (cache.t3.micro) in the same VPC
2. Update `REDIS_HOST` in your `.env` to the ElastiCache endpoint
3. Remove the `redis` service from `docker-compose.yml`

### RDS Instead of Docker PostgreSQL

Similarly for production database:

1. Use the RDS instance from CDK (or create one manually)
2. Update `DATABASE_URL` to point to the RDS endpoint
3. Remove the `postgres` service from `docker-compose.yml`
4. Run migrations against RDS:

```bash
DATABASE_URL=postgresql://dbadmin:<password>@<rds-endpoint>:5432/bulk_email \
  npx prisma migrate deploy
```

---

### Production Docker Compose (Minimal — App Only)

When using RDS + ElastiCache, your `docker-compose.yml` simplifies to:

```yaml
version: "3.8"
services:
  backend:
    build: ./backend
    ports:
      - "4000:4000"
    env_file: .env
    restart: unless-stopped

  worker:
    build: ./worker
    env_file: .env
    restart: unless-stopped

  frontend:
    build:
      context: ./frontend
      args:
        NEXT_PUBLIC_API_URL: ${NEXT_PUBLIC_API_URL}
    ports:
      - "3000:3000"
    depends_on:
      - backend
    restart: unless-stopped
```

---

## Troubleshooting

### Common Issues

| Problem | Solution |
|---------|----------|
| `ECONNREFUSED` on database | Check `DATABASE_URL`, ensure postgres container is healthy |
| `ECONNREFUSED` on Redis | Check `REDIS_HOST`/`REDIS_PORT`, ensure redis is running |
| Frontend can't reach backend | Check `NEXT_PUBLIC_API_URL` matches your backend URL |
| CORS errors | Ensure `CORS_ORIGIN` matches the exact origin (protocol + domain + port) |
| SES sending fails | Verify sender email in SES, check AWS credentials |
| `P1001: Can't reach database` | Database isn't ready yet — wait for healthcheck or retry |
| Worker not processing jobs | Check worker logs, ensure REDIS_HOST points to the right host |
| Prisma migration fails | Check DATABASE_URL is correct and database exists |

### Useful Commands

```bash
# View all logs
docker compose logs -f

# View specific service
docker compose logs backend -f

# Restart a single service
docker compose restart worker

# Rebuild after code changes
docker compose up --build -d

# Check database
docker compose exec postgres psql -U user -d bulk_email -c "\dt"

# Check Redis queue
docker compose exec redis redis-cli KEYS "bull:*"

# Reset everything
docker compose down -v  # WARNING: deletes all data
```

### Health Checks

```bash
# Backend
curl http://localhost:4000/health

# Frontend
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000

# Database connectivity (from backend container)
docker compose exec backend npx prisma db execute --stdin <<< "SELECT 1;"

# Redis
docker compose exec redis redis-cli ping
```

---

## Cost Estimation (AWS)

| Resource | Monthly Cost |
|----------|-------------|
| EC2 t3.small (1 instance, all-in-one) | ~$15 |
| RDS t3.micro (PostgreSQL) | ~$15 |
| ElastiCache t3.micro (Redis) | ~$12 |
| NAT Gateway (if using VPC) | ~$32 |
| SES | $0.10 per 1,000 emails |
| S3 + SQS | < $2 |
| **Total (low volume)** | **~$75/month** |

To reduce costs:
- Skip NAT Gateway: place EC2 in a public subnet
- Skip ElastiCache: run Redis in Docker on the EC2
- Skip RDS: run PostgreSQL in Docker (less reliable but cheaper)
- **Cheapest viable**: Single EC2 t3.small with full Docker Compose = ~$15/month
