# AWS Deployment Context

## Prerequisites

- AWS account with IAM credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`)
- AWS CLI configured (`~/.aws/credentials` or env vars)
- CDK bootstrapped in target account/region

## Resources Created by CDK Stack

| Resource | Service | Purpose |
|----------|---------|---------|
| VPC | EC2 | Network isolation (2 AZs, 1 NAT gateway) |
| Upload Bucket | S3 | CSV file storage |
| Email Queue | SQS | Async email job processing |
| Dead Letter Queue | SQS | Failed messages after 3 retries |
| Database | RDS PostgreSQL (t3.micro) | Campaigns, recipients, logs |
| SES Events Topic | SNS | Bounce/complaint/delivery notifications |

## Deployment Commands

```bash
cd infra
pnpm install
pnpm cdk bootstrap   # first time only
pnpm deploy
```

## Stack Outputs

After deployment, the stack outputs:
- `BucketName` — S3 bucket for CSV uploads
- `QueueUrl` — SQS queue URL for email jobs
- `DbEndpoint` — RDS PostgreSQL endpoint
- `SesEventsTopicArn` — SNS topic for SES event publishing

## Estimated Monthly Cost (us-east-1)

| Resource | ~Cost |
|----------|-------|
| RDS t3.micro | $15/mo |
| NAT Gateway | $32/mo |
| SQS | < $1/mo (low volume) |
| S3 | < $1/mo |
| SES | $0.10 per 1,000 emails |

## SES Setup

1. Verify sender email/domain in SES console
2. Request production access (sandbox limits to verified addresses only)
3. Configure SES event publishing to the SNS topic for bounce/complaint tracking

## Environment Variables (from stack outputs)

```
DATABASE_URL=postgresql://dbadmin:<password>@<DbEndpoint>:5432/bulk_email
AWS_REGION=us-east-1
SQS_QUEUE_URL=<QueueUrl output>
S3_BUCKET_NAME=<BucketName output>
```
