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

import * as dns from "dns";
import * as https from "https";
import * as net from "net";
import * as path from "path";
import { URL } from "url";

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MiB

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
]);

const BLOCKED_HTTP_HEADERS = new Set([
  "host",
  "metadata-flavor",
  "x-google-metadata-request",
]);

export function isDataUri(value: string): boolean {
  return /^data:/i.test(value.trim());
}

function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (lower.startsWith("[") && lower.endsWith("]")) {
    return lower.slice(1, -1);
  }
  return lower;
}

/**
 * Validates that an attachment URL uses https:// and does not target
 * known local/metadata hostnames.
 */
export function isAllowedAttachmentUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") {
      return false;
    }
    const host = normalizeHostname(parsed.hostname);
    if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost")) {
      return false;
    }
    if (net.isIP(host) && isBlockedIp(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips sensitive/spoofable headers (such as Host and GCP metadata headers)
 * while preserving caller-supplied headers for public HTTPS attachment fetches.
 */
export function sanitizeHttpHeaders(
  headers?: Record<string, string> | null
): Record<string, string> | undefined {
  if (!headers) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!BLOCKED_HTTP_HEADERS.has(key.toLowerCase())) {
      result[key] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const octets = parts.map((p) => {
    if (!/^\d+$/.test(p)) {
      return NaN;
    }
    const n = Number(p);
    return n >= 0 && n <= 255 ? n : NaN;
  });
  return octets.some(Number.isNaN) ? null : octets;
}

function isBlockedIpv4(ip: string): boolean {
  const o = parseIpv4(ip);
  if (!o) {
    return true; // Fail closed on unparseable address
  }
  const [a, b, c] = o;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC 1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(ip: string): number[] | null {
  const clean = ip.toLowerCase().split("%")[0];
  // Handle IPv4-embedded suffix (e.g., ::ffff:169.254.169.254)
  const lastColon = clean.lastIndexOf(":");
  let normalized = clean;
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4(clean.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    normalized = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;

  const groups = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right];
  if (groups.length !== 8) return null;

  const words = groups.map((g) => {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return NaN;
    return parseInt(g, 16);
  });
  return words.some(Number.isNaN) ? null : words;
}

/**
 * Returns true if the IP address is non-public (private, loopback, link-local,
 * metadata, multicast, reserved, or unparseable).
 */
export function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    const w = expandIpv6(ip);
    if (!w) return true;
    const isAllZeroPrefix =
      w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0;
    // :: (unspecified) and ::1 (loopback)
    if (
      isAllZeroPrefix &&
      w[5] === 0 &&
      w[6] === 0 &&
      (w[7] === 0 || w[7] === 1)
    ) {
      return true;
    }
    // ::ffff:0:0/96 IPv4-mapped and ::/96 IPv4-compatible
    if (isAllZeroPrefix && (w[5] === 0xffff || w[5] === 0)) {
      const v4 = `${w[6] >> 8}.${w[6] & 0xff}.${w[7] >> 8}.${w[7] & 0xff}`;
      return isBlockedIpv4(v4);
    }
    // 64:ff9b::/96 NAT64 well-known prefix
    if (
      w[0] === 0x0064 &&
      w[1] === 0xff9b &&
      w[2] === 0 &&
      w[3] === 0 &&
      w[4] === 0 &&
      w[5] === 0
    ) {
      const v4 = `${w[6] >> 8}.${w[6] & 0xff}.${w[7] >> 8}.${w[7] & 0xff}`;
      return isBlockedIpv4(v4);
    }
    // 100::/64 discard-only
    if (w[0] === 0x0100 && w[1] === 0 && w[2] === 0 && w[3] === 0) return true;
    // 2001:db8::/32 documentation
    if (w[0] === 0x2001 && w[1] === 0x0db8) return true;
    // fc00::/7 Unique Local Addresses (includes GCP IPv6 metadata fd20:ce::254)
    if ((w[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 link-local
    if ((w[0] & 0xffc0) === 0xfe80) return true;
    // ff00::/8 multicast
    if ((w[0] & 0xff00) === 0xff00) return true;
    return false;
  }
  return true; // Fail closed
}

export interface LookupResult {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<LookupResult[]>;

const defaultDnsLookup: DnsLookupFn = (hostname: string) =>
  dns.promises.lookup(hostname, { all: true, verbatim: true });

async function resolveAndValidateHost(
  hostname: string,
  lookupFn: DnsLookupFn
): Promise<LookupResult[]> {
  const cleanHost = normalizeHostname(hostname);
  if (
    !cleanHost ||
    BLOCKED_HOSTNAMES.has(cleanHost) ||
    cleanHost.endsWith(".localhost")
  ) {
    throw new Error(`Blocked attachment host: ${hostname}`);
  }

  const ipVersion = net.isIP(cleanHost);
  if (ipVersion) {
    if (isBlockedIp(cleanHost)) {
      throw new Error(`Blocked non-public attachment IP: ${cleanHost}`);
    }
    return [{ address: cleanHost, family: ipVersion }];
  }

  const records = await lookupFn(cleanHost);
  if (!records || records.length === 0) {
    throw new Error(`Failed to resolve attachment host: ${hostname}`);
  }
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error(
        `Attachment host ${hostname} resolved to blocked IP ${record.address}`
      );
    }
  }
  return records;
}

/**
 * Builds an https.request lookup callback pinned to pre-validated DNS records.
 * Returns all validated addresses when opts.all is true (preserving Node 20+
 * autoSelectFamily dual-stack fallback) and prefers IPv4 for single-address
 * lookups. Supports both 2-argument and 3-argument dns.lookup call signatures.
 */
export function createPinnedLookup(
  records: LookupResult[]
): net.LookupFunction {
  return (_host, opts, cb) => {
    const callback = typeof opts === "function" ? opts : cb;
    const dnsOpts: dns.LookupOptions =
      typeof opts === "object" && opts !== null ? opts : {};
    const requestedFamily = dnsOpts.family;
    const candidates =
      requestedFamily === 4 || requestedFamily === 6
        ? records.filter((r) => r.family === requestedFamily)
        : records;

    if (candidates.length === 0) {
      const err: NodeJS.ErrnoException = new Error(
        `No validated IP address available for requested family ${requestedFamily}`
      );
      err.code = "ENOTFOUND";
      (callback as (err: NodeJS.ErrnoException | null) => void)(err);
      return;
    }

    if ((dnsOpts as dns.LookupAllOptions).all) {
      (
        callback as (
          err: NodeJS.ErrnoException | null,
          addresses: dns.LookupAddress[]
        ) => void
      )(
        null,
        candidates.map((r) => ({ address: r.address, family: r.family }))
      );
    } else {
      const preferred = candidates.find((r) => r.family === 4) ?? candidates[0];
      (
        callback as (
          err: NodeJS.ErrnoException | null,
          address: string,
          family: number
        ) => void
      )(null, preferred.address, preferred.family);
    }
  };
}

export interface FetchedAttachment {
  content: Buffer;
  contentType?: string;
  filename?: string;
}

/**
 * Fetches a remote https:// attachment while defending against SSRF,
 * DNS rebinding, redirect-to-internal-IP, and oversized responses.
 */
export async function fetchRemoteAttachment(
  rawUrl: string,
  options?: {
    httpHeaders?: Record<string, string> | null;
    lookupFn?: DnsLookupFn;
    maxRedirects?: number;
    maxBytes?: number;
    timeoutMs?: number;
  }
): Promise<FetchedAttachment> {
  const lookupFn = options?.lookupFn ?? defaultDnsLookup;
  const maxRedirects = options?.maxRedirects ?? MAX_REDIRECTS;
  const maxBytes = options?.maxBytes ?? MAX_ATTACHMENT_BYTES;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const initialHeaders = sanitizeHttpHeaders(options?.httpHeaders);

  let currentUrl = rawUrl;

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    if (!isAllowedAttachmentUrl(currentUrl)) {
      throw new Error(
        `Disallowed attachment URL (must be a public https:// URL): ${currentUrl}`
      );
    }
    const parsed = new URL(currentUrl);
    const pinnedRecords = await resolveAndValidateHost(
      parsed.hostname,
      lookupFn
    );

    const response = await new Promise<{
      statusCode: number;
      location?: string;
      contentType?: string;
      body?: Buffer;
    }>((resolve, reject) => {
      const cleanHost = normalizeHostname(parsed.hostname);
      const req = https.request(
        {
          protocol: parsed.protocol,
          hostname: cleanHost,
          port: parsed.port || 443,
          path: `${parsed.pathname}${parsed.search}`,
          method: "GET",
          // Only send caller-supplied headers on the initial request, not
          // across redirects, to avoid leaking credentials cross-origin.
          ...(redirects === 0 && initialHeaders
            ? { headers: initialHeaders }
            : {}),
          ...(net.isIP(cleanHost) ? {} : { servername: cleanHost }),
          // Pin the TCP connection to pre-validated IPs to prevent DNS rebinding
          // while preserving dual-stack fallback via autoSelectFamily.
          lookup: createPinnedLookup(pinnedRecords),
          timeout: timeoutMs,
        },
        (res) => {
          const statusCode = res.statusCode ?? 0;
          const location =
            typeof res.headers.location === "string"
              ? res.headers.location
              : undefined;

          if (statusCode >= 300 && statusCode < 400 && location) {
            res.resume();
            resolve({ statusCode, location });
            return;
          }

          if (statusCode < 200 || statusCode >= 300) {
            res.resume();
            reject(
              new Error(
                `Failed to fetch remote attachment (HTTP ${statusCode})`
              )
            );
            return;
          }

          const contentLength = Number(res.headers["content-length"]);
          if (!Number.isNaN(contentLength) && contentLength > maxBytes) {
            res.destroy();
            reject(
              new Error(
                `Remote attachment exceeds maximum allowed size of ${maxBytes} bytes`
              )
            );
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          res.on("data", (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > maxBytes) {
              res.destroy();
              reject(
                new Error(
                  `Remote attachment exceeds maximum allowed size of ${maxBytes} bytes`
                )
              );
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () => {
            const rawCt = res.headers["content-type"];
            const contentType =
              typeof rawCt === "string"
                ? rawCt.split(";")[0].trim()
                : undefined;
            resolve({
              statusCode,
              contentType,
              body: Buffer.concat(chunks),
            });
          });
          res.on("error", reject);
        }
      );

      req.on("timeout", () => {
        req.destroy(new Error(`Timed out fetching remote attachment`));
      });
      req.on("error", reject);
      req.end();
    });

    if (
      response.statusCode >= 300 &&
      response.statusCode < 400 &&
      response.location
    ) {
      if (redirects === maxRedirects) {
        throw new Error(`Too many redirects while fetching remote attachment`);
      }
      currentUrl = new URL(response.location, parsed).toString();
      continue;
    }

    const basename = path.posix.basename(parsed.pathname);
    let filename: string | undefined =
      basename && basename !== "/" ? basename : undefined;
    if (filename) {
      try {
        filename = decodeURIComponent(filename);
      } catch {
        // Fallback to raw basename if decoding fails
      }
    }

    return {
      content: response.body!,
      contentType: response.contentType,
      filename,
    };
  }

  throw new Error(`Too many redirects while fetching remote attachment`);
}

/**
 * Resolves any remote https:// attachment references (`href` or `path`) into
 * in-memory `content` buffers using SSRF-safe fetching, and strips `href`,
 * `path` (for remote URLs), and `httpHeaders` before passing to Nodemailer.
 */
export async function resolveAttachments(
  attachments: any[] | undefined,
  fetchFn: typeof fetchRemoteAttachment = fetchRemoteAttachment
): Promise<any[] | undefined> {
  if (!attachments || attachments.length === 0) {
    return attachments;
  }

  return Promise.all(
    attachments.map(async (attachment) => {
      const { href, path: attachmentPath, httpHeaders, ...rest } = attachment;
      const source = href || attachmentPath;

      if (!source || typeof source !== "string") {
        return rest;
      }

      if (isDataUri(source)) {
        return { ...rest, path: source };
      }

      const fetched = await fetchFn(source, { httpHeaders });
      return {
        ...rest,
        content: fetched.content,
        filename: rest.filename || fetched.filename,
        ...(rest.contentType || !fetched.contentType
          ? {}
          : { contentType: fetched.contentType }),
      };
    })
  );
}
