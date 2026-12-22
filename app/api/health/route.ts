import { isDemoMode } from "@/lib/settings";
import { errorResponse, json } from "../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const demoMode = await isDemoMode();
    return json({ ok: true, demoMode, time: new Date().toISOString() });
  } catch (error) {
    return errorResponse(error);
  }
}