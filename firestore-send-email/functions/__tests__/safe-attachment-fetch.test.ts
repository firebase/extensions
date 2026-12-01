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

import {
  createPinnedLookup,
  fetchRemoteAttachment,
  isAllowedAttachmentUrl,
  isBlockedIp,
  isDataUri,
  resolveAttachments,
  sanitizeHttpHeaders,
} from "../src/safe-attachment-fetch";

describe("safe-attachment-fetch", () => {
  describe("isDataUri", () => {
    it("accepts data: URIs", () => {
      expect(isDataUri("data:text/plain;base64,SGVsbG8=")).toBe(true);
      expect(isDataUri("DATA:image/png;base64,AAAA")).toBe(true);
    });

    it("rejects non-data URIs", () => {
      expect(isDataUri("/proc/self/environ")).toBe(false);
      expect(isDataUri("https://example.com/file.pdf")).toBe(false);
    });
  });

  describe("isAllowedAttachmentUrl", () => {
    it("allows public https:// URLs", () => {
      expect(
        isAllowedAttachmentUrl(
          "https://storage.googleapis.com/bucket/report.pdf"
        )
      ).toBe(true);
    });

    it("rejects http://, file://, bare paths, and metadata hostnames", () => {
      expect(isAllowedAttachmentUrl("http://example.com/file.pdf")).toBe(false);
      expect(isAllowedAttachmentUrl("file:///etc/passwd")).toBe(false);
      expect(isAllowedAttachmentUrl("/proc/self/environ")).toBe(false);
      expect(isAllowedAttachmentUrl("./assets/logo.png")).toBe(false);
      expect(
        isAllowedAttachmentUrl(
          "https://metadata.google.internal/computeMetadata/v1/"
        )
      ).toBe(false);
      expect(isAllowedAttachmentUrl("https://169.254.169.254/")).toBe(false);
      expect(isAllowedAttachmentUrl("https://[::1]/secret")).toBe(false);
      expect(isAllowedAttachmentUrl("https://[::ffff:169.254.169.254]/")).toBe(
        false
      );
      expect(isAllowedAttachmentUrl("https://localhost/admin")).toBe(false);
    });
  });

  describe("sanitizeHttpHeaders", () => {
    it("preserves caller headers while stripping metadata and Host headers", () => {
      expect(
        sanitizeHttpHeaders({
          Authorization: "Bearer token",
          "X-Api-Key": "secret",
          "Metadata-Flavor": "Google",
          "X-Google-Metadata-Request": "True",
          Host: "evil.example.com",
        })
      ).toEqual({
        Authorization: "Bearer token",
        "X-Api-Key": "secret",
      });
    });

    it("returns undefined when no headers remain", () => {
      expect(sanitizeHttpHeaders({ "Metadata-Flavor": "Google" })).toBe(
        undefined
      );
      expect(sanitizeHttpHeaders(undefined)).toBe(undefined);
    });
  });

  describe("isBlockedIp", () => {
    it.each([
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "::ffff:169.254.169.254",
      "::ffff:a9fe:a9fe",
      "::ffff:127.0.0.1",
      "64:ff9b::169.254.169.254",
      "fc00::1",
      "fd20:ce::254",
      "fe80::1",
      "ff02::1",
      "not-an-ip",
    ])("blocks non-public IP %s", (ip) => {
      expect(isBlockedIp(ip)).toBe(true);
    });

    it.each(["8.8.8.8", "142.250.190.46", "2606:4700:4700::1111"])(
      "allows public IP %s",
      (ip) => {
        expect(isBlockedIp(ip)).toBe(false);
      }
    );
  });

  describe("fetchRemoteAttachment", () => {
    it("rejects hostnames that resolve to a metadata or private IP", async () => {
      await expect(
        fetchRemoteAttachment("https://rebind.example.com/secret", {
          lookupFn: async () => [{ address: "169.254.169.254", family: 4 }],
        })
      ).rejects.toThrow(/blocked IP/i);

      await expect(
        fetchRemoteAttachment("https://dual.example.com/secret", {
          lookupFn: async () => [
            { address: "8.8.8.8", family: 4 },
            { address: "10.0.0.5", family: 4 },
          ],
        })
      ).rejects.toThrow(/blocked IP/i);
    });
  });

  describe("createPinnedLookup", () => {
    const dualStack = [
      { address: "2606:4700:4700::1111", family: 6 },
      { address: "142.250.190.46", family: 4 },
    ];

    it("returns all validated records when opts.all is true", (done) => {
      const lookup = createPinnedLookup(dualStack);
      lookup(
        "storage.googleapis.com",
        { all: true } as any,
        (err, addresses: any) => {
          expect(err).toBeNull();
          expect(addresses).toEqual(dualStack);
          done();
        }
      );
    });

    it("prefers IPv4 when opts.all is false and family is unspecified", (done) => {
      const lookup = createPinnedLookup(dualStack);
      lookup("storage.googleapis.com", {}, (err, address, family) => {
        expect(err).toBeNull();
        expect(address).toBe("142.250.190.46");
        expect(family).toBe(4);
        done();
      });
    });

    it("supports 2-argument lookup(hostname, callback) calls", (done) => {
      const lookup = createPinnedLookup(dualStack) as any;
      lookup(
        "storage.googleapis.com",
        (err: any, address: any, family: any) => {
          expect(err).toBeNull();
          expect(address).toBe("142.250.190.46");
          expect(family).toBe(4);
          done();
        }
      );
    });
  });

  describe("resolveAttachments", () => {
    it("preserves inline content and data: URIs while resolving https:// href/path and forwarding httpHeaders", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        content: Buffer.from("pdf-bytes"),
        contentType: "application/pdf",
        filename: "report.pdf",
      });

      const resolved = await resolveAttachments(
        [
          { filename: "inline.txt", content: "hello" },
          { path: "data:text/plain;base64,SGVsbG8=" },
          {
            href: "https://storage.googleapis.com/bucket/report.pdf",
            httpHeaders: { Authorization: "Bearer token" },
          },
        ],
        mockFetch
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://storage.googleapis.com/bucket/report.pdf",
        { httpHeaders: { Authorization: "Bearer token" } }
      );
      expect(resolved).toEqual([
        { filename: "inline.txt", content: "hello" },
        { path: "data:text/plain;base64,SGVsbG8=" },
        {
          filename: "report.pdf",
          content: Buffer.from("pdf-bytes"),
          contentType: "application/pdf",
        },
      ]);
    });
  });
});
