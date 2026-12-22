import { describe, expect, it } from "vitest";
import { isAllowedIntegrationUrl, isHttpUrl } from "@/lib/url-policy";
import { safeExternalUrl } from "@/lib/utils";

describe("integration URL policy", () => {
  it("allows HTTPS remote endpoints and HTTP loopback endpoints", () => {
    expect(isAllowedIntegrationUrl("https://api.example.com/v1")).toBe(true);
    expect(isAllowedIntegrationUrl("http://localhost:11434/v1")).toBe(true);
    expect(isAllowedIntegrationUrl("http://127.0.0.1:8080/webhook")).toBe(true);
    expect(isAllowedIntegrationUrl("http://[::1]:8080")).toBe(true);
  });

  it("rejects plaintext remote, credentialed, and non-HTTP URLs", () => {
    expect(isAllowedIntegrationUrl("http://api.example.com/v1")).toBe(false);
    expect(isAllowedIntegrationUrl("https://user:pass@example.com/v1")).toBe(false);
    expect(isAllowedIntegrationUrl("file:///etc/passwd")).toBe(false);
    expect(isAllowedIntegrationUrl("javascript:alert(1)")).toBe(false);
  });

  it("keeps a separate broad HTTP validator for non-secret source endpoints", () => {
    expect(isHttpUrl("http://example.com/rss.xml")).toBe(true);
    expect(isHttpUrl("https://example.com/feed")).toBe(true);
    expect(isHttpUrl("ftp://example.com")).toBe(false);
    expect(isHttpUrl("not-a-url")).toBe(false);
  });


  it("sanitizes external content links before rendering", () => {
    expect(safeExternalUrl("https://example.com/news")).toBe("https://example.com/news");
    expect(safeExternalUrl("javascript:alert(1)")).toBe("#");
    expect(safeExternalUrl("data:text/html,boom")).toBe("#");
  });
});
