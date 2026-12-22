import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeCron } from "../../app/api/_lib/cron";

const request = (headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/cron/collect", { headers });

describe("cron authorization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows local development without a secret", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CRON_SECRET", "");
    expect(authorizeCron(request())).toBeNull();
  });

  it("fails closed in production when the secret is missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "");
    expect(authorizeCron(request())?.status).toBe(503);
  });

  it("requires an exact bearer or x-cron-secret match when configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect(authorizeCron(request())?.status).toBe(401);
    expect(authorizeCron(request({ authorization: "Bearer wrong" }))?.status).toBe(401);
    expect(authorizeCron(request({ authorization: "Bearer s3cret-value" }))).toBeNull();
    expect(authorizeCron(request({ "x-cron-secret": "s3cret-value" }))).toBeNull();
  });
});
