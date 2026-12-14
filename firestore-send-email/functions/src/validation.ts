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

import { z } from "zod";
import { logger } from "firebase-functions/v1";

// Reject HTTP headers containing non-RFC-9110 characters or ones that present a SSRF risk
const HTTP_HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9a-zA-Z]+$/;
const RESTRICTED_HTTP_HEADERS = new Set([
  "host",
  "x-google-metadata-request",
  "metadata-flavor",
]);

/**
 * Custom error class for validation failures.
 */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/**
 * Schema for email attachments
 */
export const attachmentSchema = z
  .object({
    filename: z.string().nullable().optional(),
    content: z
      .union([z.string(), z.instanceof(Buffer)])
      .nullable()
      .optional(),
    path: z
      .string()
      .refine(isSafeURI, {
        message: "Attachment 'path' must be a https:// or data: URL",
      })
      .nullable()
      .optional(),
    href: z
      .string()
      .refine(isHTTPURI, {
        message: "Attachment 'href' must be a https:// URL",
      })
      .nullable()
      .optional(),
    httpHeaders: z
      .record(z.string(), z.string())
      .refine(noUnsafeHeaders, {
        message: "Attachment 'httpHeaders' cannot contain restricted keys",
      })
      .nullable()
      .optional(),
    contentType: z.string().nullable().optional(),
    contentDisposition: z.string().nullable().optional(),
    cid: z.string().nullable().optional(),
    encoding: z.string().nullable().optional(),
    headers: z.record(z.string(), z.string()).nullable().optional(),
    raw: z.string().nullable().optional(),
    tls: z
      .unknown()
      .refine((v) => v === undefined, {
        message: "Attachment 'tls' is not allowed",
      })
      .optional(),
  })
  .passthrough()
  .transform((data) => {
    // Only keep properties that are defined in the schema
    const validKeys = [
      "filename",
      "content",
      "path",
      "href",
      "httpHeaders",
      "contentType",
      "contentDisposition",
      "cid",
      "encoding",
      "headers",
      "raw",
    ];
    return Object.fromEntries(
      Object.entries(data).filter(([key]) => validKeys.includes(key))
    );
  });

export const attachmentsSchema = z
  .array(attachmentSchema)
  .optional()
  .transform((attachments) =>
    attachments
      ? attachments.filter((attachment) => Object.keys(attachment).length > 0)
      : undefined
  );

/**
 * Base schema for email message content.
 */
const baseMessageSchema = z.object({
  subject: z.string().optional(),
  text: z.string().nullable().optional(),
  html: z.string().nullable().optional(),
  attachments: attachmentsSchema,
});

/**
 * Schema for standard email messages requiring subject and text/html content.
 */
const standardMessageSchema = baseMessageSchema
  .extend({ subject: z.string() })
  .refine((data) => !!data.text || !!data.html, {
    message: "At least one of 'text' or 'html' must be provided in message",
  });

/**
 * Schema for template-based messages (subject and content optional).
 */
const templateMessageSchema = baseMessageSchema.optional();

/**
 * Schema for SendGrid-specific configuration options.
 */
const sendGridSchema = z
  .object({
    templateId: z.string().optional(),
    dynamicTemplateData: z.record(z.string(), z.any()).optional(),
    mailSettings: z.record(z.string(), z.any()).optional(),
    customArgs: z.record(z.string(), z.string()).optional(),
    ipPoolName: z.string().optional(),
  })
  .refine(
    (data) => {
      return !data.dynamicTemplateData || data.templateId;
    },
    {
      message:
        "Field 'templateId' is required when 'dynamicTemplateData' is provided",
      path: ["templateId"],
    }
  );

/**
 * Schema for custom email templates.
 */
const templateSchema = z.object({
  name: z.string().min(1, "Template name cannot be empty"),
  data: z.record(z.string(), z.any()).optional(),
});

/**
 * Schema for email recipients (single email or array of emails).
 */
const recipientSchema = z.union([z.string(), z.array(z.string())]);

/**
 * Schema for arrays of UIDs.
 */
const uidArraySchema = z.array(z.string().min(1));

/**
 * Main schema for the entire email payload.
 */
const payloadSchema = z
  .object({
    to: recipientSchema.optional(),
    cc: recipientSchema.optional(),
    bcc: recipientSchema.optional(),
    toUids: uidArraySchema.optional(),
    ccUids: uidArraySchema.optional(),
    bccUids: uidArraySchema.optional(),
    from: z.string().optional(),
    replyTo: z.string().optional(),
    message: baseMessageSchema.optional(),
    template: templateSchema.optional(),
    sendGrid: sendGridSchema.optional(),
    categories: z.array(z.string()).optional(),
  })
  .refine(
    (data) => {
      const hasRecipients = [
        data.to,
        data.cc,
        data.bcc,
        data.toUids,
        data.ccUids,
        data.bccUids,
      ].some((field) => (Array.isArray(field) ? field.length > 0 : field));

      return hasRecipients;
    },
    {
      message: "Email must have at least one recipient",
    }
  )
  .refine(
    (data) => {
      return !!(data.message || data.template || data.sendGrid);
    },
    {
      message:
        "Email configuration must include either a 'message', 'template', or 'sendGrid' object",
    }
  );

/**
 * Formats Zod validation errors into human-readable error messages.
 * @param error - The Zod error to format
 * @param context - The context or field name where the error occurred
 * @returns A formatted error message string
 */
function formatZodError(
  error: z.ZodError,
  context: string = "email configuration"
): string {
  const issues = error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : context;
    switch (issue.code) {
      case "invalid_type":
        if (issue.expected === "string") {
          return `Field '${path}' must be a string`;
        }
        if (issue.expected === "array") {
          if (
            issue.received === "object" &&
            issue.path[issue.path.length - 1] === "attachments"
          ) {
            return `Field '${path}' must be an array. To send a single attachment, wrap it in an array: [{ filename: '...', path: '...' }]`;
          }
          return `Field '${path}' must be an array`;
        }
        if (issue.expected === "object" || issue.expected === "record") {
          return `Field '${path}' must be a map`;
        }
        return `Field '${path}' must be ${issue.expected}`;
      case "invalid_format":
        if (issue.format === "email") {
          return `Field '${path}' must be a valid email address`;
        }
        return `Field '${path}' is invalid`;
      case "too_small":
        if (issue.minimum === 1) {
          return `Field '${path}' cannot be empty`;
        }
        return `Field '${path}' is required`;
      case "invalid_union":
        if (path === "template") {
          return `Field '${path}' must be a map with a 'name' field`;
        }
        return `Field '${path}' must be either a string or an array of strings`;
      case "custom":
        return issue.message;
      default:
        return issue.message;
    }
  });
  return `Invalid ${context}: ${issues.join(". ")}`;
}

/**
 * Adjusts Zod error issues by adding a path prefix.
 * @param error - The Zod error to adjust
 * @param pathPrefix - The prefix to add to error paths
 * @returns A new Zod error with adjusted paths
 */
function adjustZodErrorIssues(
  error: z.ZodError,
  pathPrefix: string[]
): z.ZodError {
  const adjustedIssues = error.issues.map((issue) => ({
    ...issue,
    path: [...pathPrefix, ...issue.path],
  }));
  return new z.ZodError(adjustedIssues);
}

/**
 * Validates a specific field using a Zod schema and throws a ValidationError on failure.
 * @param fieldValue - The value to validate
 * @param schema - The Zod schema to use for validation
 * @param fieldName - The name of the field being validated
 * @param context - The context for error messages
 * @throws {ValidationError} When validation fails
 */
function validateField(
  fieldValue: any,
  schema: z.ZodSchema,
  fieldName: string,
  context: string
): void {
  const result = schema.safeParse(fieldValue);
  if (!result.success) {
    const adjustedError = adjustZodErrorIssues(result.error, [fieldName]);
    throw new ValidationError(formatZodError(adjustedError, context));
  }
}

/**
 * Parses attachments with attachmentsSchema, throwing a ValidationError that names the field on failure.
 * @param attachments - The attachments value to parse
 * @param path - The path of the field the attachments came from
 * @param context - The context for error messages
 * @returns The parsed attachments
 * @throws {ValidationError} When validation fails
 */
export function parseAttachments(
  attachments: unknown,
  path: string[],
  context: string
) {
  const result = attachmentsSchema.safeParse(attachments);
  if (!result.success) {
    const adjustedError = adjustZodErrorIssues(result.error, path);
    throw new ValidationError(formatZodError(adjustedError, context));
  }
  return result.data;
}

/**
 * Validates an email payload against predefined schemas.
 * Validates specific fields first (sendGrid, template, message) with context-specific error messages,
 * then validates the entire payload structure.
 * @param payload - The email payload to validate
 * @throws {ValidationError} When validation fails
 */
export function validatePayload(payload: any) {
  try {
    if (payload.sendGrid !== undefined) {
      validateField(
        payload.sendGrid,
        sendGridSchema,
        "sendGrid",
        "sendGrid configuration"
      );
    }

    if (payload.template !== undefined) {
      validateField(
        payload.template,
        templateSchema,
        "template",
        "template configuration"
      );
    }

    if (payload.message && Object.keys(payload.message).length > 0) {
      const messageSchema = payload.template
        ? templateMessageSchema
        : standardMessageSchema;
      validateField(
        payload.message,
        messageSchema,
        "message",
        "message configuration"
      );
    }

    const result = payloadSchema.safeParse(payload);
    if (!result.success) {
      throw new ValidationError(formatZodError(result.error));
    }
  } catch (error) {
    if (error instanceof ValidationError) {
      logger.error("Validation failed:", error.message);
      throw error;
    }
    logger.error("Unexpected validation error:", error);
    throw new ValidationError(
      "An unexpected error occurred while validating the email configuration"
    );
  }
}

/**
 * attachment "path" properties must be either data:
 * or http(s):// URIs, to disallow exfiltration of local
 * filesystem.
 */
function isSafeURI(value: string) {
  return /^data:/i.test(value) || isHTTPURI(value);
}

/**
 * attachment "href" properties must be http(s):// URIs.
 */
function isHTTPURI(value: string) {
  return /^https:\/\//i.test(value);
}

/**
 * Headers indicative of trying to block Cloud anti-SSRF
 * validation, or that have no legitimate reason to be set,
 * should be disallowed.
 */
function noUnsafeHeaders(headers: Record<string, string>) {
  for (const key of Object.keys(headers)) {
    const trimmed = key.trim();
    if (
      key !== trimmed ||
      !HTTP_HEADER_NAME_REGEX.test(key) ||
      RESTRICTED_HTTP_HEADERS.has(trimmed.toLowerCase())
    ) {
      return false;
    }
  }
  return true;
}
