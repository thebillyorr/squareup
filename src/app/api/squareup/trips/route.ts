import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/squareup/api";
import { createTrip } from "@/lib/squareup/storage";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const title = typeof body.title === "string" ? body.title : "";
    const trip = await createTrip(title);
    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}
