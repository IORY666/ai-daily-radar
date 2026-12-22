import { describe, expect, it } from "vitest";
import { ApiError, readJsonObject } from "../../app/api/_lib/http";

function jsonRequest(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

describe("readJsonObject", () => {
  it("parses JSON objects", async () => {
    await expect(readJsonObject(jsonRequest('{"hello":"世界"}'))).resolves.toEqual({ hello: "世界" });
  });

  it("rejects arrays, invalid JSON, and oversized payloads", async () => {
    await expect(readJsonObject(jsonRequest("[]"))).rejects.toMatchObject({ status: 400 });
    await expect(readJsonObject(jsonRequest("not-json"))).rejects.toBeInstanceOf(ApiError);
    await expect(readJsonObject(jsonRequest(JSON.stringify({ value: "x".repeat(70_000) })))).rejects.toMatchObject({
      status: 413,
    });
    await expect(
      readJsonObject(jsonRequest("{}", { "content-length": String(70_000) })),
    ).rejects.toMatchObject({ status: 413 });
  });
});
