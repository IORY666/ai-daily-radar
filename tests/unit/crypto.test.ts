import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  decryptJson,
  encryptJson,
  maskSecret,
  signActionPayload,
  verifyActionPayload,
} from "@/lib/crypto";

const TEST_ENCRYPTION_KEY = Buffer.from("0123456789abcdef0123456789abcdef", "utf8").toString("base64");
const originalEncryptionKey = process.env.APP_ENCRYPTION_KEY;

describe("application encryption", () => {
  beforeAll(() => {
    process.env.APP_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  });

  afterAll(() => {
    if (originalEncryptionKey === undefined) {
      delete process.env.APP_ENCRYPTION_KEY;
    } else {
      process.env.APP_ENCRYPTION_KEY = originalEncryptionKey;
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("round-trips JSON values including non-ASCII text", () => {
    const value = {
      title: "AI 每日雷达",
      summary: "中文、日本語、emoji 🚀",
      nested: { enabled: true, count: 42 },
      list: [1, "二", null, { deep: "值" }],
    };

    const encrypted = encryptJson(value);
    expect(encrypted).toMatch(/^v1\./);
    expect(encrypted).not.toContain("AI 每日雷达");
    expect(decryptJson<typeof value>(encrypted)).toEqual(value);

    const encryptedAgain = encryptJson(value);
    expect(encryptedAgain).not.toBe(encrypted);
    expect(decryptJson<typeof value>(encryptedAgain)).toEqual(value);
  });

  it("throws when an encrypted payload is tampered with", () => {
    const encrypted = encryptJson({ userId: "usr_demo", secret: "example-value" });
    const parts = encrypted.split(".");
    const ciphertext = Buffer.from(parts[3], "base64url");
    ciphertext[0] ^= 0x01;
    parts[3] = ciphertext.toString("base64url");

    expect(() => decryptJson(parts.join("."))).toThrow();
    expect(() => decryptJson("v1.invalid")).toThrow();
  });

  it("masks secrets while preserving only the requested trailing characters", () => {
    const secret = "sk-live-example-secret-987654";
    const masked = maskSecret(secret);

    expect(masked).toBe("••••••7654");
    expect(masked).not.toContain("example");
    expect(maskSecret("sk-abcdef", 2)).toBe("••••••ef");
    expect(maskSecret("tiny")).toBe("••••••");
    expect(maskSecret(null)).toBe("");
    expect(maskSecret("   ")).toBe("••••••");
  });
});

describe("action payload signatures", () => {
  beforeAll(() => {
    process.env.APP_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  });

  afterAll(() => {
    if (originalEncryptionKey === undefined) {
      delete process.env.APP_ENCRYPTION_KEY;
    } else {
      process.env.APP_ENCRYPTION_KEY = originalEncryptionKey;
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("round-trips a signed payload", () => {
    const token = signActionPayload(
      { userId: "usr_demo", action: "unsubscribe", contentId: "content_demo" },
      300,
    );
    const verified = verifyActionPayload<{
      userId: string;
      action: string;
      contentId: string;
    }>(token);

    expect(token.split(".")).toHaveLength(2);
    expect(verified).toMatchObject({
      userId: "usr_demo",
      action: "unsubscribe",
      contentId: "content_demo",
    });
    expect(verified?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it("rejects payload or signature tampering", () => {
    const token = signActionPayload({ userId: "usr_demo", action: "unsubscribe" }, 300);
    const [encoded, signature] = token.split(".");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    const forged = Buffer.from(
      JSON.stringify({ ...payload, userId: "usr_attacker" }),
      "utf8",
    ).toString("base64url");
    const changedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;

    expect(verifyActionPayload(`${forged}.${signature}`)).toBeNull();
    expect(verifyActionPayload(`${encoded}.${changedSignature}`)).toBeNull();
  });

  it("rejects expired payloads", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T00:00:00.000Z"));

    const token = signActionPayload({ userId: "usr_demo", action: "confirm" }, 60);
    expect(verifyActionPayload(token)).not.toBeNull();

    vi.setSystemTime(new Date("2026-12-22T00:01:01.000Z"));
    expect(verifyActionPayload(token)).toBeNull();
  });
});
