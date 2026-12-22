import { z } from "zod";
import { runCollection } from "@/lib/pipeline/collect";
import { runDigestGeneration } from "@/lib/pipeline/digest";
import { errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  mode: z.enum(["collect", "digest"]),
});

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: "mode 必须是 collect 或 digest" }, 400);
    }

    if (parsed.data.mode === "collect") {
      return json(await runCollection({ force: true }));
    }
    return json(await runDigestGeneration({ force: true }));
  } catch (error) {
    return errorResponse(error);
  }
}