import type { CurrencyCode } from "./currency";

export type SplitPerson = {
  id: string;
  name: string;
  createdAt: string;
};

export type SplitExpense = {
  id: string;
  description: string;
  payerId: string;
  // Amounts below are stored in the trip's display currency (converted and
  // locked at save time), so all balance math runs in a single currency.
  amountCents: number;
  itemizedCents: Record<string, number>;
  evenCents: number;
  evenParticipantIds: string[];
  createdAt: string;
  // Currency the expense was entered in, plus the rate locked when it was
  // saved (originalCurrency -> tripCurrency). Originals let us repopulate the
  // edit form in the currency the user actually typed.
  currency: CurrencyCode;
  exchangeRate: number;
  originalAmountCents: number;
  originalItemizedCents: Record<string, number>;
  originalEvenCents: number;
};

export type SplitHistoryEvent = {
  id: string;
  action:
    | "trip.created"
    | "person.added"
    | "person.deleted"
    | "expense.added"
    | "expense.updated"
    | "expense.deleted";
  message: string;
  createdAt: string;
};

export type SplitTrip = {
  id: string;
  title: string;
  currency: CurrencyCode;
  people: SplitPerson[];
  expenses: SplitExpense[];
  history?: SplitHistoryEvent[];
  createdAt: string;
  updatedAt: string;
};

export type Settlement = {
  fromId: string;
  toId: string;
  amountCents: number;
};

export type Balance = {
  personId: string;
  cents: number;
};
