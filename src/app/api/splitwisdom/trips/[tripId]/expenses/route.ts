import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/splitwisdom/api";
import {
  addExpense,
  deleteExpense,
  updateExpense,
} from "@/lib/splitwisdom/storage";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ tripId: string }>;
};

export async function POST(req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const body = await readJson(req);
    const trip = await addExpense(tripId, {
      description: typeof body.description === "string" ? body.description : "",
      payerId: typeof body.payerId === "string" ? body.payerId : "",
      currency: body.currency,
      amountCents: body.amountCents,
      itemizedCents: body.itemizedCents,
      evenCents: body.evenCents,
      evenParticipantIds: body.evenParticipantIds,
    });

    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const body = await readJson(req);
    const expenseId = typeof body.expenseId === "string" ? body.expenseId : "";
    const trip = await updateExpense(tripId, expenseId, {
      description: typeof body.description === "string" ? body.description : "",
      payerId: typeof body.payerId === "string" ? body.payerId : "",
      currency: body.currency,
      amountCents: body.amountCents,
      itemizedCents: body.itemizedCents,
      evenCents: body.evenCents,
      evenParticipantIds: body.evenParticipantIds,
    });

    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(req: Request, context: Context) {
  try {
    const { tripId } = await context.params;
    const queryExpenseId = new URL(req.url).searchParams.get("expenseId");
    const body = await readJson(req);
    const bodyExpenseId = typeof body.expenseId === "string" ? body.expenseId : "";
    const expenseId = queryExpenseId ?? bodyExpenseId;
    const trip = await deleteExpense(tripId, expenseId);
    return NextResponse.json({ trip });
  } catch (error) {
    return jsonError(error);
  }
}
