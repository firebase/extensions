/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as nodemailer from "nodemailer";
import * as admin from "firebase-admin";
import * as Handlebars from "handlebars";

type HandlebarsTemplateDelegate = Handlebars.TemplateDelegate;
export interface Config {
  location: string;
  database: string;
  databaseRegion: string;
  mailCollection: string;
  smtpConnectionUri?: string;
  smtpPassword?: string;
  defaultFrom: string;
  defaultReplyTo?: string;
  usersCollection?: string;
  templatesCollection?: string;
  testing?: boolean;
  TTLExpireType?: string;
  TTLExpireValue?: number;
  tls?: string;
  host?: Hosts | string;
  port?: number;
  secure?: boolean;
  user?: string;
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  authenticationType: AuthenticatonType;
}
export interface Attachment {
  filename?: string;
  content?: string;
  path?: string;
  encoding?: string;
  raw?: string;
  href?: string;
  httpHeaders?: Record<string, string>;
  contentDisposition?: string;
  contentType?: string;
  headers?: any;
  cid?: string;
}

export interface TemplateGroup {
  subject?: HandlebarsTemplateDelegate;
  html?: HandlebarsTemplateDelegate;
  text?: HandlebarsTemplateDelegate;
  amp?: HandlebarsTemplateDelegate;
  attachments?: HandlebarsTemplateDelegate;
}

export interface TemplateData {
  name: string;
  subject?: string;
  html?: string;
  text?: string;
  amp?: string;
  partial?: boolean;
  attachments?: Attachment[];
}

export interface Delivery {
  startTime: admin.firestore.Timestamp;
  endTime: admin.firestore.Timestamp;
  leaseExpireTime: admin.firestore.Timestamp;
  state: "PENDING" | "PROCESSING" | "RETRY" | "SUCCESS" | "ERROR";
  attempts: number;
  error?: string;
  expireAt?: admin.firestore.Timestamp;
  info?: {
    messageId: string;
    accepted: string[];
    rejected: string[];
    pending: string[];
  };
}

export interface QueuePayload {
  delivery?: Delivery;
  message?: nodemailer.SendMailOptions;
  template?: {
    name: string;
    data?: { [key: string]: any };
  };
  sendGrid?: {
    templateId?: string;
    dynamicTemplateData?: { [key: string]: any };
    mailSettings?: { [key: string]: any };
    customArgs?: Record<string, string>;
    ipPoolName?: string;
  };
  to: string[];
  toUids?: string[];
  cc: string[];
  ccUids?: string[];
  bcc: string[];
  bccUids?: string[];
  from?: string;
  replyTo?: string;
  headers?: any;
  attachments: Attachment[];
  categories?: string[];
}

// Define the expected format for SendGrid attachments
export interface SendGridAttachment {
  content: string; // Base64-encoded string
  filename: string;
  type?: string;
  disposition?: string;
  contentId?: string;
}

export enum AuthenticatonType {
  OAuth2 = "OAuth2",
  UsernamePassword = "UsernamePassword",
  ApiKey = "ApiKey",
}

export enum Hosts {
  Gmail = "smtp.gmail.com",
  SendGrid = "smtp.sendgrid.net",
  Outlook = "smtp-mail.outlook.com",
  Hotmail = "smtp.live.com",
}

export interface ExtendedSendMailOptions extends nodemailer.SendMailOptions {
  categories?: string[];
  templateId?: string;
  dynamicTemplateData?: Record<string, any>;
  mailSettings?: Record<string, any>;
  customArgs?: Record<string, string>;
  ipPoolName?: string;
}
