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

export function expenseShares(expense: SplitExpense) {
  const shares: Record<string, number> = { ...expense.itemizedCents };
  const evenShares = allocateEvenly(
    expense.evenCents,
    expense.evenParticipantIds,
    expense.payerId,
  );

  for (const [personId, cents] of Object.entries(evenShares)) {
    shares[personId] = (shares[personId] ?? 0) + cents;
  }

  return shares;
}

export function calculateBalances(
  people: SplitPerson[],
  expenses: SplitExpense[],
): Balance[] {
  const balances = Object.fromEntries(people.map((p) => [p.id, 0]));

  for (const expense of expenses) {
    balances[expense.payerId] =
      (balances[expense.payerId] ?? 0) + expense.amountCents;

    for (const [personId, cents] of Object.entries(expenseShares(expense))) {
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
