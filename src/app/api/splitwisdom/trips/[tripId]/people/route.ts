import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/splitwisdom/api";
import { addPerson, deletePerson } from "@/lib/splitwisdom/storage";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ tripId: string }>;
};

export async function POST(req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const body = await readJson(req);
    const name = typeof body.name === "string" ? body.name : "";
    const trip = await addPerson(tripId, name);
    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const queryPersonId = new URL(req.url).searchParams.get("personId");
    const body = await readJson(req);
    const bodyPersonId = typeof body.personId === "string" ? body.personId : "";
    const personId = queryPersonId ?? bodyPersonId;
    const trip = await deletePerson(tripId, personId);
    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}
