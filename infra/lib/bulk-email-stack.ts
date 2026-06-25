import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ses from "aws-cdk-lib/aws-ses";
import * as sesActions from "aws-cdk-lib/aws-ses-actions";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

export class BulkEmailStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // VPC
    const vpc = new ec2.Vpc(this, "Vpc", { maxAzs: 2, natGateways: 1 });

    // S3 bucket for CSV uploads
    const uploadBucket = new s3.Bucket(this, "UploadBucket", {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // SQS queue for email jobs
    const dlq = new sqs.Queue(this, "EmailDLQ", { retentionPeriod: cdk.Duration.days(14) });
    const emailQueue = new sqs.Queue(this, "EmailQueue", {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
    });

    // RDS PostgreSQL
    const db = new rds.DatabaseInstance(this, "Database", {
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_15 }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.MICRO),
      vpc,
      databaseName: "bulk_email",
      credentials: rds.Credentials.fromGeneratedSecret("dbadmin"),
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      deletionProtection: false,
    });

    // SNS topic for SES event publishing
    const sesEventsTopic = new sns.Topic(this, "SesEventsTopic");

    // Outputs
    new cdk.CfnOutput(this, "BucketName", { value: uploadBucket.bucketName });
    new cdk.CfnOutput(this, "QueueUrl", { value: emailQueue.queueUrl });
    new cdk.CfnOutput(this, "DbEndpoint", { value: db.dbInstanceEndpointAddress });
    new cdk.CfnOutput(this, "SesEventsTopicArn", { value: sesEventsTopic.topicArn });
  }
}
