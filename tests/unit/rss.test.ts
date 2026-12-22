import { describe, expect, it } from "vitest";
import { normalizeFeedAuthor } from "@/lib/collectors/rss";

describe("normalizeFeedAuthor", () => {
  it("handles plain strings and arrays", () => {
    expect(normalizeFeedAuthor("  Ada   Lovelace ")).toBe("Ada Lovelace");
    expect(normalizeFeedAuthor(["Ada", "Grace", "Ada"])).toBe("Ada, Grace");
  });

  it("extracts names from Atom author objects", () => {
    expect(normalizeFeedAuthor({ name: ["Molly McHugh-Johnson"], title: ["Contributor"] })).toBe("Molly McHugh-Johnson");
    expect(normalizeFeedAuthor({ $: { xmlns: "http://www.w3.org/2005/Atom" }, name: "James Manyika" })).toBe("James Manyika");
  });

  it("returns null for empty or unsupported values", () => {
    expect(normalizeFeedAuthor(undefined)).toBeNull();
    expect(normalizeFeedAuthor({ name: [""] })).toBeNull();
    expect(normalizeFeedAuthor(42)).toBeNull();
  });
});
