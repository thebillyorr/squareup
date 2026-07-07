import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/splitwisdom/api";
import { createTrip } from "@/lib/splitwisdom/storage";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const title = typeof body.title === "string" ? body.title : "";
    const trip = await createTrip(title, body.currency);
    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}
