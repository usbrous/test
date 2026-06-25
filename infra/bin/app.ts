#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { BulkEmailStack } from "../lib/bulk-email-stack";

const app = new cdk.App();
new BulkEmailStack(app, "BulkEmailStack", {
  env: { region: process.env.CDK_DEFAULT_REGION || "us-east-1" },
});
