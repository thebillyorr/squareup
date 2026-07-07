import { CURRENCIES, type CurrencyCode } from "./currency";
import type { Balance, Settlement, SplitExpense, SplitPerson } from "./types";

export function formatMoney(cents: number, currency?: CurrencyCode) {
  const symbol = currency ? CURRENCIES[currency].symbol : "$";
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${symbol}${(abs / 100).toFixed(2)}`;
}

// Converts a set of components (itemized lines + the even bucket) into the
// target currency while guaranteeing they still sum exactly to the converted
// total. Uses largest-remainder rounding so the "receipt matches splits"
// invariant survives currency conversion.
export function convertComponents(
  components: Array<{ key: string; cents: number }>,
  originalTotalCents: number,
  rate: number,
): { convertedTotal: number; converted: Record<string, number> } {
  const convertedTotal = Math.round(originalTotalCents * rate);
  const parts = components.map((component) => {
    const exact = component.cents * rate;
    const floor = Math.floor(exact);
    return { key: component.key, cents: floor, frac: exact - floor };
  });

  const used = parts.reduce((sum, part) => sum + part.cents, 0);
  let remainder = convertedTotal - used;

  const byFracDesc = [...parts].sort((a, b) => b.frac - a.frac);
  let index = 0;
  while (remainder > 0 && byFracDesc.length > 0) {
    byFracDesc[index % byFracDesc.length].cents += 1;
    remainder -= 1;
    index += 1;
  }

  const byFracAsc = [...parts].sort((a, b) => a.frac - b.frac);
  let guard = 0;
  index = 0;
  while (remainder < 0 && byFracAsc.length > 0 && guard < byFracAsc.length * 4) {
    const part = byFracAsc[index % byFracAsc.length];
    if (part.cents > 0) {
      part.cents -= 1;
      remainder += 1;
    }
    index += 1;
    guard += 1;
  }

  const converted: Record<string, number> = {};
  for (const part of parts) converted[part.key] = part.cents;
  return { convertedTotal, converted };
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
