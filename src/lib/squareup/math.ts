import type { Balance, Settlement, SplitExpense, SplitPerson } from "./types";

export function formatMoney(cents: number) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

export function allocateEvenly(
  totalCents: number,
  participantIds: string[],
  payerId: string,
) {
  const uniqueIds = Array.from(new Set(participantIds));
  const shares: Record<string, number> = {};

  if (totalCents <= 0 || uniqueIds.length === 0) {
    return shares;
  }

  const base = Math.floor(totalCents / uniqueIds.length);
  let remainder = totalCents - base * uniqueIds.length;

  for (const id of uniqueIds) {
    shares[id] = base;
  }

  // The payer volunteered their card, so they receive leftover cents last.
  const remainderOrder = [
    ...uniqueIds.filter((id) => id !== payerId),
    ...uniqueIds.filter((id) => id === payerId),
  ];

  for (const id of remainderOrder) {
    if (remainder <= 0) break;
    shares[id] += 1;
    remainder -= 1;
  }

  return shares;
}

// Distributes a total across people weighted by `weights`, using
// largest-remainder rounding so the parts sum to exactly `totalCents`. People
// with zero (or missing) weight get nothing. Returns {} when there is nothing
// to weight against, letting the caller decide on a fallback.
export function allocateProportionally(
  totalCents: number,
  weights: Record<string, number>,
): Record<string, number> {
  const shares: Record<string, number> = {};
  if (totalCents <= 0) return shares;

  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  const weightSum = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (weightSum <= 0) return shares;

  const parts = entries.map(([id, weight]) => {
    const exact = (totalCents * weight) / weightSum;
    const floor = Math.floor(exact);
    return { id, cents: floor, frac: exact - floor };
  });

  const used = parts.reduce((sum, part) => sum + part.cents, 0);
  let remainder = totalCents - used;

  const byFracDesc = [...parts].sort((a, b) => b.frac - a.frac);
  let index = 0;
  while (remainder > 0 && byFracDesc.length > 0) {
    byFracDesc[index % byFracDesc.length].cents += 1;
    remainder -= 1;
    index += 1;
  }

  for (const part of parts) shares[part.id] = part.cents;
  return shares;
}

export function expenseShares(expense: SplitExpense, allPersonIds?: string[]) {
  const shares: Record<string, number> = { ...expense.itemizedCents };
  const evenShares = allocateEvenly(
    expense.evenCents,
    expense.evenParticipantIds,
    expense.payerId,
  );

  for (const [personId, cents] of Object.entries(evenShares)) {
    shares[personId] = (shares[personId] ?? 0) + cents;
  }

  const proportionalCents = expense.proportionalCents ?? 0;
  if (proportionalCents > 0) {
    // Weight by each person's pre-proportional tab (itemized + even share).
    const proportionalShares = allocateProportionally(proportionalCents, shares);
    const distributed = Object.values(proportionalShares).reduce(
      (sum, cents) => sum + cents,
      0,
    );
    // Nobody has a tab to weight against: fall back to an even split across
    // everyone on the trip.
    const finalShares =
      distributed > 0
        ? proportionalShares
        : allocateEvenly(
            proportionalCents,
            allPersonIds ?? Object.keys(shares),
            expense.payerId,
          );

    for (const [personId, cents] of Object.entries(finalShares)) {
      shares[personId] = (shares[personId] ?? 0) + cents;
    }
  }

  return shares;
}

export function calculateBalances(
  people: SplitPerson[],
  expenses: SplitExpense[],
): Balance[] {
  const balances = Object.fromEntries(people.map((p) => [p.id, 0]));
  const allPersonIds = people.map((p) => p.id);

  for (const expense of expenses) {
    balances[expense.payerId] =
      (balances[expense.payerId] ?? 0) + expense.amountCents;

    for (const [personId, cents] of Object.entries(
      expenseShares(expense, allPersonIds),
    )) {
      balances[personId] = (balances[personId] ?? 0) - cents;
    }
  }

  return people.map((person) => ({
    personId: person.id,
    cents: balances[person.id] ?? 0,
  }));
}

export function simplifySettlements(balances: Balance[]): Settlement[] {
  const debtors = balances
    .filter((b) => b.cents < 0)
    .map((b) => ({ ...b, cents: -b.cents }))
    .sort((a, b) => b.cents - a.cents);
  const creditors = balances
    .filter((b) => b.cents > 0)
    .map((b) => ({ ...b }))
    .sort((a, b) => b.cents - a.cents);

  const settlements: Settlement[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountCents = Math.min(debtor.cents, creditor.cents);

    if (amountCents > 0) {
      settlements.push({
        fromId: debtor.personId,
        toId: creditor.personId,
        amountCents,
      });
    }

    debtor.cents -= amountCents;
    creditor.cents -= amountCents;

    if (debtor.cents === 0) debtorIndex += 1;
    if (creditor.cents === 0) creditorIndex += 1;
  }

  return settlements;
}
