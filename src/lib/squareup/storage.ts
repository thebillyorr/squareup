import "server-only";

import { Firestore } from "@google-cloud/firestore";
import { randomBytes, randomUUID } from "crypto";
import type {
  SplitExpense,
  SplitHistoryEvent,
  SplitPerson,
  SplitTrip,
} from "./types";

const COLLECTION = "splitWisdomTrips";

let firestore: Firestore | undefined;

function db() {
  firestore ??= new Firestore();
  return firestore;
}

function tripRef(tripId: string) {
  return db().collection(COLLECTION).doc(tripId);
}

function nowIso() {
  return new Date().toISOString();
}

function shortId() {
  return randomBytes(7).toString("base64url");
}

function personId() {
  return `p_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function expenseId() {
  return `e_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function historyId() {
  return `h_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function historyEvent(
  action: SplitHistoryEvent["action"],
  message: string,
): SplitHistoryEvent {
  return {
    id: historyId(),
    action,
    message,
    createdAt: nowIso(),
  };
}

function withHistory(trip: SplitTrip, event: SplitHistoryEvent): SplitHistoryEvent[] {
  return [event, ...(trip.history ?? [])].slice(0, 250);
}

export class SquareUpError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function createTrip(title: string) {
  const timestamp = nowIso();
  const trip: SplitTrip = {
    id: shortId(),
    title: title.trim() || "Untitled trip",
    people: [],
    expenses: [],
    history: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  trip.history = [
    historyEvent("trip.created", `Created trip "${trip.title}".`),
  ];

  await tripRef(trip.id).create(trip);
  return trip;
}

export async function getTrip(tripId: string) {
  const snap = await tripRef(tripId).get();
  if (!snap.exists) return null;
  return normalizeTrip(snap.data() as SplitTrip);
}

// Strips any legacy multi-currency fields off older records so the app reads
// and writes clean single-currency data. The stored `amountCents`/`evenCents`/
// `itemizedCents` were already the trip-currency amounts, so nothing is lost.
function normalizeTrip(trip: SplitTrip): SplitTrip {
  return {
    id: trip.id,
    title: trip.title,
    people: trip.people ?? [],
    expenses: (trip.expenses ?? []).map((expense) => ({
      id: expense.id,
      description: expense.description,
      payerId: expense.payerId,
      amountCents: expense.amountCents,
      itemizedCents: expense.itemizedCents ?? {},
      evenCents: expense.evenCents,
      evenParticipantIds: expense.evenParticipantIds ?? [],
      proportionalCents: expense.proportionalCents ?? 0,
      createdAt: expense.createdAt,
    })),
    history: trip.history ?? [],
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
  };
}

export async function addPerson(tripId: string, name: string) {
  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SquareUpError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const cleanName = name.trim();
    if (!cleanName) throw new SquareUpError("Name is required");
    if (cleanName.length > 50) throw new SquareUpError("Name is too long");

    const person: SplitPerson = {
      id: personId(),
      name: cleanName,
      createdAt: nowIso(),
    };

    const nextTrip = {
      ...trip,
      people: [...trip.people, person],
      history: withHistory(
        trip,
        historyEvent("person.added", `Added ${person.name}.`),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

export async function deletePerson(tripId: string, personIdToDelete: string) {
  if (!personIdToDelete) {
    throw new SquareUpError("Choose a person to delete");
  }

  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SquareUpError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const person = trip.people.find((p) => p.id === personIdToDelete);
    if (!person) throw new SquareUpError("Person not found", 404);
    const isReferenced = trip.expenses.some(
      (expense) =>
        expense.payerId === personIdToDelete ||
        personIdToDelete in expense.itemizedCents ||
        expense.evenParticipantIds.includes(personIdToDelete),
    );

    if (isReferenced) {
      throw new SquareUpError("People with expenses cannot be deleted");
    }

    const nextTrip = {
      ...trip,
      people: trip.people.filter((person) => person.id !== personIdToDelete),
      history: withHistory(
        trip,
        historyEvent("person.deleted", `Deleted ${person?.name ?? "a person"}.`),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

export type ExpenseInput = {
  description: string;
  payerId: string;
  amountCents: unknown;
  itemizedCents: unknown;
  evenCents: unknown;
  evenParticipantIds: unknown;
  proportionalCents: unknown;
};

export async function addExpense(tripId: string, input: ExpenseInput) {
  const ref = tripRef(tripId);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SquareUpError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const peopleIds = new Set(trip.people.map((p) => p.id));

    if (!peopleIds.has(input.payerId)) {
      throw new SquareUpError("Choose a valid payer");
    }

    const priced = priceExpense(input, peopleIds);

    const expense: SplitExpense = {
      id: expenseId(),
      description:
        (typeof input.description === "string" ? input.description : "").trim() ||
        "Expense",
      payerId: input.payerId,
      createdAt: nowIso(),
      ...priced,
    };

    const nextTrip = {
      ...trip,
      expenses: [expense, ...trip.expenses],
      history: withHistory(
        trip,
        historyEvent(
          "expense.added",
          `Added ${expense.description} for ${formatCents(expense.amountCents)}.`,
        ),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

export async function updateExpense(
  tripId: string,
  expenseIdToUpdate: string,
  input: ExpenseInput,
) {
  const ref = tripRef(tripId);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SquareUpError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const existingExpense = trip.expenses.find(
      (expense) => expense.id === expenseIdToUpdate,
    );
    if (!existingExpense) throw new SquareUpError("Expense not found", 404);

    const peopleIds = new Set(trip.people.map((p) => p.id));
    if (!peopleIds.has(input.payerId)) {
      throw new SquareUpError("Choose a valid payer");
    }

    const priced = priceExpense(input, peopleIds);

    const updatedExpense: SplitExpense = {
      ...existingExpense,
      description:
        (typeof input.description === "string" ? input.description : "").trim() ||
        "Expense",
      payerId: input.payerId,
      ...priced,
    };

    const nextTrip = {
      ...trip,
      expenses: trip.expenses.map((expense) =>
        expense.id === expenseIdToUpdate ? updatedExpense : expense,
      ),
      history: withHistory(
        trip,
        historyEvent(
          "expense.updated",
          `Updated ${updatedExpense.description} (${formatCents(
            updatedExpense.amountCents,
          )}).`,
        ),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

export async function deleteExpense(tripId: string, expenseIdToDelete: string) {
  if (!expenseIdToDelete) {
    throw new SquareUpError("Choose an expense to delete");
  }

  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SquareUpError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const expense = trip.expenses.find(
      (expense) => expense.id === expenseIdToDelete,
    );
    if (!expense) throw new SquareUpError("Expense not found", 404);
    const nextTrip = {
      ...trip,
      expenses: trip.expenses.filter((expense) => expense.id !== expenseIdToDelete),
      history: withHistory(
        trip,
        historyEvent(
          "expense.deleted",
          `Deleted ${expense?.description ?? "an expense"}${
            expense ? ` (${formatCents(expense.amountCents)})` : ""
          }.`,
        ),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

function formatCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

// Cleans and validates the user-entered amounts, ensuring the itemized lines
// plus the even and proportional buckets exactly match the receipt total.
function priceExpense(
  input: ExpenseInput,
  peopleIds: Set<string>,
): Pick<
  SplitExpense,
  | "amountCents"
  | "itemizedCents"
  | "evenCents"
  | "evenParticipantIds"
  | "proportionalCents"
> {
  const itemizedCents = cleanCentsMap(input.itemizedCents, peopleIds);
  const evenParticipantIds = Array.from(
    new Set(Array.isArray(input.evenParticipantIds) ? input.evenParticipantIds : []),
  ).filter((id): id is string => typeof id === "string" && peopleIds.has(id));
  const evenCents = cleanCents(input.evenCents);
  const proportionalCents = cleanCents(input.proportionalCents);
  const amountCents = cleanCents(input.amountCents);
  const itemizedTotal = Object.values(itemizedCents).reduce(
    (sum, cents) => sum + cents,
    0,
  );
  const splitTotal = itemizedTotal + evenCents + proportionalCents;

  if (amountCents <= 0) {
    throw new SquareUpError("Expense amount must be greater than zero");
  }
  if (amountCents !== splitTotal) {
    throw new SquareUpError("Split amounts must match the receipt total");
  }
  if (evenCents > 0 && evenParticipantIds.length === 0) {
    throw new SquareUpError("Choose who shares the even split");
  }

  return {
    amountCents,
    itemizedCents,
    evenCents,
    evenParticipantIds,
    proportionalCents,
  };
}

function cleanCents(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return 0;
  return value;
}

function cleanCentsMap(
  value: unknown,
  allowedIds: Set<string>,
): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  return Object.fromEntries(
    Object.entries(value)
      .filter(([id]) => allowedIds.has(id))
      .map(([id, cents]): [string, number] => [id, cleanCents(cents)])
      .filter(([, cents]) => cents > 0),
  );
}
