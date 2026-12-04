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

import { validatePayload, ValidationError } from "../src/validation";
import { preparePayload } from "../src/prepare-payload";

describe("validatePayload", () => {
  describe("valid payloads", () => {
    it("should validate a standard message payload", () => {
      const validPayload = {
        to: "test@example.com",
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a message with HTML content", () => {
      const validPayload = {
        to: "test@example.com",
        message: {
          subject: "Test Subject",
          html: "<p>Test message</p>",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a SendGrid template payload", () => {
      const validPayload = {
        to: "test@example.com",
        sendGrid: {
          templateId: "d-template-id",
          dynamicTemplateData: {
            name: "Test User",
          },
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a custom template payload", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: {
            name: "Test User",
          },
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate multiple recipients", () => {
      const validPayload = {
        to: ["test1@example.com", "test2@example.com"],
        cc: ["cc1@example.com"],
        bcc: ["bcc1@example.com"],
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate UID-based recipients", () => {
      const validPayload = {
        toUids: ["user1", "user2"],
        ccUids: ["user3"],
        bccUids: ["user4"],
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate payload with optional fields", () => {
      const validPayload = {
        to: "test@example.com",
        from: "sender@example.com",
        replyTo: "reply@example.com",
        categories: ["category1", "category2"],
        message: {
          subject: "Test Subject",
          text: "Test message",
          attachments: [],
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate payload with friendly name in from field", () => {
      const validPayload = {
        to: "test@example.com",
        from: "Friendly Firebaser test@example.com",
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a template payload without html/text fields", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: {
            name: "Test User",
          },
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a template payload with message override", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: {
            name: "Test User",
          },
        },
        message: {
          subject: "Custom Subject",
          attachments: [],
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate a template payload with empty data", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate template with message containing only subject", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
        },
        message: {
          subject: "Test Subject",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate template with message containing optional fields", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: { name: "User" },
        },
        message: {
          subject: "Test Subject",
          attachments: [],
          categories: ["category1"],
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate template payload when message has no html or text", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: { userName: "John Doe" },
        },
        message: {
          subject: "Welcome!",
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate template with completely empty message object", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: { userName: "John Doe" },
        },
        message: {
          // Completely empty - template provides everything
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });

    it("should validate template without message object", () => {
      const validPayload = {
        to: "test@example.com",
        template: {
          name: "EGFMB64MzmVz0Or75ctL",
          data: { userName: "cabljac", name: "jacob" },
        },
      };
      expect(() => validatePayload(validPayload)).not.toThrow();
    });
  });

  it("should validate a SendGrid payload with customArgs", () => {
    const validPayload = {
      to: "test@example.com",
      sendGrid: {
        templateId: "d-template-id",
        customArgs: { campaign: "welcome", source: "signup" },
      },
    };
    expect(() => validatePayload(validPayload)).not.toThrow();
  });

  it("should validate a SendGrid payload with ipPoolName", () => {
    const validPayload = {
      to: "test@example.com",
      sendGrid: {
        templateId: "d-template-id",
        ipPoolName: "transactional",
      },
    };
    expect(() => validatePayload(validPayload)).not.toThrow();
  });

  it("should validate a SendGrid payload with only mailSettings", () => {
    const validPayload = {
      to: "test@example.com",
      sendGrid: {
        mailSettings: {
          sandboxMode: {
            enable: true,
          },
        },
      },
    };
    expect(() => validatePayload(validPayload)).not.toThrow();
  });

  describe("invalid payloads", () => {
    it("should throw ValidationError for message without text or html", () => {
      const invalidPayload = {
        to: "test@example.com",
        message: {
          subject: "Test Subject",
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid message configuration: At least one of 'text' or 'html' must be provided in message"
      );
    });

    it("should throw ValidationError for SendGrid template with dynamicTemplateData but no templateId", () => {
      const invalidPayload = {
        to: "test@example.com",
        sendGrid: {
          dynamicTemplateData: {
            name: "Test User",
          },
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid sendGrid configuration: Field 'templateId' is required when 'dynamicTemplateData' is provided"
      );
    });

    it("should throw ValidationError for SendGrid customArgs with non-string values", () => {
      const invalidPayload = {
        to: "test@example.com",
        sendGrid: {
          customArgs: { campaign: 123 },
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
    });

    it("should throw ValidationError for SendGrid ipPoolName with non-string value", () => {
      const invalidPayload = {
        to: "test@example.com",
        sendGrid: {
          ipPoolName: 123,
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
    });

    it("should throw ValidationError for custom template without name", () => {
      const invalidPayload = {
        to: "test@example.com",
        template: {
          data: {
            name: "Test User",
          },
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid template configuration: Field 'template.name' must be a string"
      );
    });

    it("should throw ValidationError when no recipients are provided", () => {
      const invalidPayload = {
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid email configuration: Email must have at least one recipient"
      );
    });

    it("should throw ValidationError for invalid field types", () => {
      const invalidPayload = {
        to: 123,
        message: {
          subject: "Test Subject",
          text: "Test message",
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid email configuration: Field 'to' must be either a string or an array of strings"
      );
    });

    it("should throw ValidationError when no message, template, or sendGrid is provided", () => {
      const invalidPayload = {
        to: "test@example.com",
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid email configuration: Email configuration must include either a 'message', 'template', or 'sendGrid' object"
      );
    });

    it("should throw ValidationError for message without subject", () => {
      const invalidPayload = {
        to: "test@example.com",
        message: {
          text: "Test message",
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid message configuration: Field 'message.subject' must be a string"
      );
    });

    it("should throw ValidationError for template with invalid name type", () => {
      const invalidPayload = {
        to: "test@example.com",
        template: {
          name: 123,
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid template configuration: Field 'template.name' must be a string"
      );
    });

    it("should throw ValidationError for template with invalid type", () => {
      const invalidPayload = {
        to: "test@example.com",
        template: 123,
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid template configuration: Field 'template' must be a map"
      );
    });

    it("should throw ValidationError for template with invalid data type", () => {
      const invalidPayload = {
        to: "test@example.com",
        template: {
          name: "welcome-email",
          data: "invalid-data",
        },
      };
      expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
      expect(() => validatePayload(invalidPayload)).toThrow(
        "Invalid template configuration: Field 'template.data' must be a map"
      );
    });
  });

  describe("attachment validation", () => {
    describe("valid attachments", () => {
      it("should validate plain text attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "hello.txt",
                content: "Hello world!",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate binary buffer attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "buffer.txt",
                content: Buffer.from("Hello world!", "utf8"),
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate attachment with custom content type", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "data.bin",
                content: Buffer.from("deadbeef", "hex"),
                contentType: "application/octet-stream",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate remote file attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "license.txt",
                href: "https://raw.githubusercontent.com/nodemailer/nodemailer/master/LICENSE",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate base64 encoded attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "photo.jpg",
                content: "/9j/4AAQSkZJRgABAQAAAQABAAD…",
                encoding: "base64",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate data URI attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                path: "data:text/plain;base64,SGVsbG8gd29ybGQ=",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate pre-built MIME node attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                raw: [
                  "Content-Type: text/plain; charset=utf-8",
                  'Content-Disposition: attachment; filename="greeting.txt"',
                  "",
                  "Hello world!",
                ].join("\r\n"),
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate attachment with implicit filename from https URL", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                path: "https://example.com/image.png",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate embedded image attachment", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            html: '<p><img src="cid:logo@nodemailer" alt="Nodemailer logo"></p>',
            attachments: [
              {
                filename: "logo.png",
                path: "https://example.com/assets/logo.png",
                cid: "logo@nodemailer",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate attachment with safe custom httpHeaders", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "report.pdf",
                href: "https://example.com/report.pdf",
                httpHeaders: {
                  Authorization: "Bearer test-token",
                  "X-Custom-Header": "custom-value",
                },
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should validate multiple attachments", () => {
        const validPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "file1.txt",
                content: "Content 1",
              },
              {
                filename: "file2.txt",
                content: "Content 2",
              },
            ],
          },
        };
        expect(() => validatePayload(validPayload)).not.toThrow();
      });

      it("should strip unknown attachment keys without template", async () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test text",
            attachments: [
              {
                filename: "report.pdf",
                href: "https://example.com/report.pdf",
                unexpectedOption: { host: "169.254.169.254" },
              },
            ],
          },
        };
        const result = await preparePayload(payload);
        expect(result.message.attachments).toEqual([
          {
            filename: "report.pdf",
            href: "https://example.com/report.pdf",
          },
        ]);
        expect("unexpectedOption" in result.message.attachments[0]).toBe(false);
      });

      it("should drop unknown-only attachments without template", async () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test text",
            attachments: [{ unknownOnly: "value" }],
          },
        };
        const result = await preparePayload(payload);
        expect(result.message.attachments).toEqual([]);
      });
    });

    describe("invalid attachments", () => {
      it("should throw error for invalid httpHeaders type", () => {
        const invalidPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "test.txt",
                href: "https://example.com",
                httpHeaders: "not-an-object",
              },
            ],
          },
        };
        expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
        expect(() => validatePayload(invalidPayload)).toThrow(
          "Invalid message configuration: Field 'message.attachments.0.httpHeaders' must be a map"
        );
      });

      it.each([
        "file:///usr/local/test.txt",
        "/etc/passwd",
        "./assets/logo.png",
        "http://example.com/file.txt",
        "data:text/plain;base64,SGVsbG8=",
      ])(
        "should throw error for attempting to retrieve attachment content from href %s",
        (link) => {
          const invalidHref = {
            to: "test@example.com",
            message: {
              subject: "Test Subject",
              text: "Test message",
              attachments: [
                {
                  filename: "test.txt",
                  href: link,
                },
              ],
            },
          };
          expect(() => validatePayload(invalidHref)).toThrow(ValidationError);
          expect(() => validatePayload(invalidHref)).toThrow(
            "Invalid message configuration: Attachment 'href' must be a https:// URL"
          );
        }
      );

      it.each([
        "file:///usr/local/test.txt",
        "/etc/passwd",
        "./assets/logo.png",
        "../secret.txt",
        "http://example.com/file.txt",
        "http://169.254.169.254/computeMetadata/v1/",
      ])(
        "should throw error for attempting to retrieve attachment content from path %s",
        (link) => {
          const invalidPath = {
            to: "test@example.com",
            message: {
              subject: "Test Subject",
              text: "Test message",
              attachments: [
                {
                  filename: "test.txt",
                  path: link,
                },
              ],
            },
          };
          expect(() => validatePayload(invalidPath)).toThrow(ValidationError);
          expect(() => validatePayload(invalidPath)).toThrow(
            "Invalid message configuration: Attachment 'path' must be a https:// or data: URL"
          );
        }
      );

      it.each([
        "host",
        "Host",
        "metadata-flavor",
        "Metadata-Flavor",
        "x-google-metadata-request",
        "X-Google-Metadata-Request",
        " Host",
        "Host ",
        "\tHost",
        "X:Invalid",
        "X Invalid",
        "X\r\nInvalid",
      ])("should throw error for restricted header %s", (headerKey) => {
        const invalidPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "test.txt",
                href: "https://example.com/file.txt",
                httpHeaders: {
                  [headerKey]: "Google",
                },
              },
            ],
          },
        };
        expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
        expect(() => validatePayload(invalidPayload)).toThrow(
          "Invalid message configuration: Attachment 'httpHeaders' cannot contain restricted keys"
        );
      });

      it("should reject attachment with tls option", async () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test text",
            attachments: [
              {
                filename: "test.txt",
                href: "https://example.com/file.txt",
                tls: {
                  headers: { "Metadata-Flavor": "Google" },
                },
              },
            ],
          },
        };
        await expect(preparePayload(payload)).rejects.toThrow(
          "Invalid message configuration: Attachment 'tls' is not allowed"
        );
      });

      it("should throw error for invalid headers type", () => {
        const invalidPayload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: [
              {
                filename: "test.txt",
                content: "test",
                headers: "not-an-object",
              },
            ],
          },
        };
        expect(() => validatePayload(invalidPayload)).toThrow(ValidationError);
        expect(() => validatePayload(invalidPayload)).toThrow(
          "Invalid message configuration: Field 'message.attachments.0.headers' must be a map"
        );
      });

      it("should accept single attachment object and normalize to array", () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: { filename: "test.txt", content: "test" },
          },
        };
        expect(() => validatePayload(payload)).not.toThrow();
      });

      it("should throw error for string attachments", () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: "invalid-string",
          },
        };
        expect(() => validatePayload(payload)).toThrow(ValidationError);
        expect(() => validatePayload(payload)).toThrow(
          "Invalid message configuration: Field 'message.attachments' must be an array"
        );
      });

      it("should throw error for number attachments", () => {
        const payload = {
          to: "test@example.com",
          message: {
            subject: "Test Subject",
            text: "Test message",
            attachments: 123,
          },
        };
        expect(() => validatePayload(payload)).toThrow(ValidationError);
        expect(() => validatePayload(payload)).toThrow(
          "Invalid message configuration: Field 'message.attachments' must be an array"
        );
      });
    });
  });

  describe("error messages", () => {
    it("should provide clear error for empty template name", () => {
      const payload = {
        to: "test@example.com",
        template: {
          name: "",
        },
      };
      expect(() => validatePayload(payload)).toThrow(ValidationError);
      expect(() => validatePayload(payload)).toThrow(
        "Invalid template configuration: Field 'template.name' cannot be empty"
      );
    });

    it("should provide clear error for empty UID in array", () => {
      const payload = {
        toUids: ["valid-uid", ""],
        message: {
          subject: "Test",
          text: "Test",
        },
      };
      expect(() => validatePayload(payload)).toThrow(ValidationError);
      expect(() => validatePayload(payload)).toThrow(
        "Invalid email configuration: Field 'toUids.1' cannot be empty"
      );
    });

    it("should provide clear error for cc as number", () => {
      const payload = {
        to: "test@example.com",
        cc: 123,
        message: {
          subject: "Test",
          text: "Test",
        },
      };
      expect(() => validatePayload(payload)).toThrow(ValidationError);
      expect(() => validatePayload(payload)).toThrow(
        "Invalid email configuration: Field 'cc' must be either a string or an array of strings"
      );
    });

    it("should provide clear error for bcc as boolean", () => {
      const payload = {
        to: "test@example.com",
        bcc: true,
        message: {
          subject: "Test",
          text: "Test",
        },
      };
      expect(() => validatePayload(payload)).toThrow(ValidationError);
      expect(() => validatePayload(payload)).toThrow(
        "Invalid email configuration: Field 'bcc' must be either a string or an array of strings"
      );
    });
  });
});
