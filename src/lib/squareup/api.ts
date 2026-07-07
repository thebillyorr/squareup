import { NextResponse } from "next/server";
import { SquareUpError } from "./storage";

export function jsonError(error: unknown) {
  if (error instanceof SquareUpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
