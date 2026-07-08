export type SplitPerson = {
  id: string;
  name: string;
  createdAt: string;
};

export type SplitExpense = {
  id: string;
  description: string;
  payerId: string;
  amountCents: number;
  itemizedCents: Record<string, number>;
  evenCents: number;
  evenParticipantIds: string[];
  // Charges (tax, service, etc.) split across everyone in proportion to their
  // pre-proportional tab (itemized + even share). No participant list: the
  // weights decide who pays, and zero-tab people pay nothing.
  proportionalCents: number;
  createdAt: string;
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
