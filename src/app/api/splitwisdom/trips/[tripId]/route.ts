import { NextResponse } from "next/server";
import { jsonError } from "@/lib/splitwisdom/api";
import { getTrip } from "@/lib/splitwisdom/storage";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ tripId: string }>;
};

export async function GET(_req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const trip = await getTrip(tripId);

    if (!trip) {
      return NextResponse.json({ error: "Trip not found" }, { status: 404 });
    }

    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}
