import { runDigestGeneration } from "@/lib/pipeline/digest";
import { authorizeCron } from "../../_lib/cron";
import { errorResponse, json } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request) {
  const unauthorized = authorizeCron(request);
  if (unauthorized) return unauthorized;
  try {
    return json(await runDigestGeneration({ dueOnly: true }));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}