import "server-only";

import { Firestore } from "@google-cloud/firestore";
import { randomBytes, randomUUID } from "crypto";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  toCurrencyCode,
  type CurrencyCode,
} from "./currency";
import { convertComponents } from "./math";
import type {
  SplitExpense,
  SplitHistoryEvent,
  SplitPerson,
  SplitTrip,
} from "./types";

const COLLECTION = "splitWisdomTrips";
const EVEN_KEY = "__even__";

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

export class SplitWisdomError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function createTrip(title: string, currency: unknown) {
  const timestamp = nowIso();
  const trip: SplitTrip = {
    id: shortId(),
    title: title.trim() || "Untitled trip",
    currency: toCurrencyCode(currency),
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

// Fills in currency fields for trips/expenses created before multi-currency
// existed, so older records keep working and read as single-currency.
function normalizeTrip(trip: SplitTrip): SplitTrip {
  const currency = toCurrencyCode(trip.currency);
  return {
    ...trip,
    currency,
    expenses: (trip.expenses ?? []).map((expense) => ({
      ...expense,
      currency: toCurrencyCode(expense.currency ?? currency),
      exchangeRate:
        typeof expense.exchangeRate === "number" ? expense.exchangeRate : 1,
      originalAmountCents:
        typeof expense.originalAmountCents === "number"
          ? expense.originalAmountCents
          : expense.amountCents,
      originalItemizedCents:
        expense.originalItemizedCents ?? expense.itemizedCents,
      originalEvenCents:
        typeof expense.originalEvenCents === "number"
          ? expense.originalEvenCents
          : expense.evenCents,
    })),
  };
}

async function fetchExchangeRate(
  from: CurrencyCode,
  to: CurrencyCode,
): Promise<number> {
  if (from === to) return 1;

  const url = `https://api.frankfurter.app/latest?amount=1&from=${from}&to=${to}`;
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    throw new SplitWisdomError(
      "Could not reach the exchange-rate service. Try again in a moment.",
      502,
    );
  }

  if (!res.ok) {
    throw new SplitWisdomError(
      "Could not fetch an exchange rate right now. Try again in a moment.",
      502,
    );
  }

  const data = (await res.json()) as { rates?: Record<string, number> };
  const rate = data.rates?.[to];
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    throw new SplitWisdomError(
      "Exchange rate unavailable right now. Try again in a moment.",
      502,
    );
  }

  return rate;
}

export async function addPerson(tripId: string, name: string) {
  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SplitWisdomError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const cleanName = name.trim();
    if (!cleanName) throw new SplitWisdomError("Name is required");
    if (cleanName.length > 50) throw new SplitWisdomError("Name is too long");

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
    throw new SplitWisdomError("Choose a person to delete");
  }

  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SplitWisdomError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const person = trip.people.find((p) => p.id === personIdToDelete);
    if (!person) throw new SplitWisdomError("Person not found", 404);
    const isReferenced = trip.expenses.some(
      (expense) =>
        expense.payerId === personIdToDelete ||
        personIdToDelete in expense.itemizedCents ||
        expense.evenParticipantIds.includes(personIdToDelete),
    );

    if (isReferenced) {
      throw new SplitWisdomError("People with expenses cannot be deleted");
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
  currency: unknown;
  amountCents: unknown;
  itemizedCents: unknown;
  evenCents: unknown;
  evenParticipantIds: unknown;
};

export async function addExpense(tripId: string, input: ExpenseInput) {
  const currency = toCurrencyCode(input.currency);
  const ref = tripRef(tripId);

  const preview = await ref.get();
  if (!preview.exists) throw new SplitWisdomError("Trip not found", 404);
  const tripCurrency = normalizeTrip(preview.data() as SplitTrip).currency;
  const rate = await fetchExchangeRate(currency, tripCurrency);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SplitWisdomError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const peopleIds = new Set(trip.people.map((p) => p.id));

    if (!peopleIds.has(input.payerId)) {
      throw new SplitWisdomError("Choose a valid payer");
    }

    const priced = priceExpense(input, peopleIds, currency, rate);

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
          `Added ${expense.description} for ${formatCents(
            expense.originalAmountCents,
            expense.currency,
          )}.`,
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
  const currency = toCurrencyCode(input.currency);
  const ref = tripRef(tripId);

  const preview = await ref.get();
  if (!preview.exists) throw new SplitWisdomError("Trip not found", 404);
  const tripCurrency = normalizeTrip(preview.data() as SplitTrip).currency;
  const rate = await fetchExchangeRate(currency, tripCurrency);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SplitWisdomError("Trip not found", 404);

    const trip = normalizeTrip(snap.data() as SplitTrip);
    const existingExpense = trip.expenses.find(
      (expense) => expense.id === expenseIdToUpdate,
    );
    if (!existingExpense) throw new SplitWisdomError("Expense not found", 404);

    const peopleIds = new Set(trip.people.map((p) => p.id));
    if (!peopleIds.has(input.payerId)) {
      throw new SplitWisdomError("Choose a valid payer");
    }

    const priced = priceExpense(input, peopleIds, currency, rate);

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
            updatedExpense.originalAmountCents,
            updatedExpense.currency,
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
    throw new SplitWisdomError("Choose an expense to delete");
  }

  return db().runTransaction(async (tx) => {
    const ref = tripRef(tripId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SplitWisdomError("Trip not found", 404);

    const trip = snap.data() as SplitTrip;
    const expense = trip.expenses.find(
      (expense) => expense.id === expenseIdToDelete,
    );
    if (!expense) throw new SplitWisdomError("Expense not found", 404);
    const nextTrip = {
      ...trip,
      expenses: trip.expenses.filter((expense) => expense.id !== expenseIdToDelete),
      history: withHistory(
        trip,
        historyEvent(
          "expense.deleted",
          `Deleted ${expense?.description ?? "an expense"}${
            expense
              ? ` (${formatCents(expense.originalAmountCents, expense.currency)})`
              : ""
          }.`,
        ),
      ),
      updatedAt: nowIso(),
    };

    tx.set(ref, nextTrip);
    return nextTrip;
  });
}

function formatCents(cents: number, currency: CurrencyCode) {
  return `${CURRENCIES[currency].symbol}${(cents / 100).toFixed(2)}`;
}

// Cleans, validates, and converts the user-entered (original-currency) amounts,
// returning both the locked converted amounts (trip currency) used for all math
// and the originals used to repopulate the edit form.
function priceExpense(
  input: ExpenseInput,
  peopleIds: Set<string>,
  currency: CurrencyCode,
  rate: number,
): Pick<
  SplitExpense,
  | "amountCents"
  | "itemizedCents"
  | "evenCents"
  | "evenParticipantIds"
  | "currency"
  | "exchangeRate"
  | "originalAmountCents"
  | "originalItemizedCents"
  | "originalEvenCents"
> {
  const originalItemized = cleanCentsMap(input.itemizedCents, peopleIds);
  const evenParticipantIds = Array.from(
    new Set(Array.isArray(input.evenParticipantIds) ? input.evenParticipantIds : []),
  ).filter((id): id is string => typeof id === "string" && peopleIds.has(id));
  const originalEven = cleanCents(input.evenCents);
  const originalAmount = cleanCents(input.amountCents);
  const itemizedTotal = Object.values(originalItemized).reduce(
    (sum, cents) => sum + cents,
    0,
  );
  const splitTotal = itemizedTotal + originalEven;

  if (originalAmount <= 0) {
    throw new SplitWisdomError("Expense amount must be greater than zero");
  }
  if (originalAmount !== splitTotal) {
    throw new SplitWisdomError("Split amounts must match the receipt total");
  }
  if (originalEven > 0 && evenParticipantIds.length === 0) {
    throw new SplitWisdomError("Choose who shares the even split");
  }

  const components: Array<{ key: string; cents: number }> = [
    ...Object.entries(originalItemized).map(([id, cents]) => ({
      key: `item:${id}`,
      cents,
    })),
  ];
  if (originalEven > 0) {
    components.push({ key: EVEN_KEY, cents: originalEven });
  }

  const { convertedTotal, converted } = convertComponents(
    components,
    originalAmount,
    rate,
  );

  const itemizedCents: Record<string, number> = {};
  for (const id of Object.keys(originalItemized)) {
    itemizedCents[id] = converted[`item:${id}`] ?? 0;
  }
  const evenCents = converted[EVEN_KEY] ?? 0;

  return {
    amountCents: convertedTotal,
    itemizedCents,
    evenCents,
    evenParticipantIds,
    currency,
    exchangeRate: rate,
    originalAmountCents: originalAmount,
    originalItemizedCents: originalItemized,
    originalEvenCents: originalEven,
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
