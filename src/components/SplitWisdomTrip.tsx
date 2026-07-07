"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  calculateBalances,
  formatMoney,
  simplifySettlements,
} from "@/lib/splitwisdom/math";
import {
  CURRENCIES,
  CURRENCY_CODES,
  DEFAULT_CURRENCY,
  type CurrencyCode,
} from "@/lib/splitwisdom/currency";
import type {
  SplitExpense,
  SplitHistoryEvent,
  SplitPerson,
  SplitTrip,
} from "@/lib/splitwisdom/types";

type ApiResult = {
  trip?: SplitTrip;
  error?: string;
};

const EMPTY_PEOPLE: SplitPerson[] = [];
const EMPTY_EXPENSES: SplitExpense[] = [];
const EMPTY_HISTORY: SplitHistoryEvent[] = [];

export function SplitWisdomTrip({ tripId }: { tripId: string }) {
  const [trip, setTrip] = useState<SplitTrip | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [newPerson, setNewPerson] = useState("");
  const [description, setDescription] = useState("");
  const [payerId, setPayerId] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [itemized, setItemized] = useState<Record<string, string>>({});
  const [evenAmount, setEvenAmount] = useState("");
  const [evenParticipantIds, setEvenParticipantIds] = useState<string[]>([]);
  const [evenSelectionTouched, setEvenSelectionTouched] = useState(false);
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editPayerId, setEditPayerId] = useState("");
  const [editTotalAmount, setEditTotalAmount] = useState("");
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [editItemized, setEditItemized] = useState<Record<string, string>>({});
  const [editEvenAmount, setEditEvenAmount] = useState("");
  const [editEvenParticipantIds, setEditEvenParticipantIds] = useState<string[]>([]);
  const [editEvenSelectionTouched, setEditEvenSelectionTouched] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const tripCurrency = trip?.currency ?? DEFAULT_CURRENCY;
  const people = trip?.people ?? EMPTY_PEOPLE;
  const expenses = trip?.expenses ?? EMPTY_EXPENSES;
  const history = trip?.history ?? EMPTY_HISTORY;
  const tripTotalCents = useMemo(
    () => expenses.reduce((sum, expense) => sum + expense.amountCents, 0),
    [expenses],
  );

  const peopleById = useMemo(
    () => Object.fromEntries(people.map((person) => [person.id, person])),
    [people],
  );
  const balances = useMemo(
    () => calculateBalances(people, expenses),
    [people, expenses],
  );
  const settlements = useMemo(() => simplifySettlements(balances), [balances]);
  const activePayerId = people.some((person) => person.id === payerId)
    ? payerId
    : (people[0]?.id ?? "");
  const activeEvenParticipantIds = useMemo(() => {
    const peopleIds = new Set(people.map((person) => person.id));
    const validIds = evenParticipantIds.filter((id) => peopleIds.has(id));
    return evenSelectionTouched ? validIds : people.map((person) => person.id);
  }, [evenParticipantIds, evenSelectionTouched, people]);
  const splitTotal = useMemo(() => {
    const itemizedTotal = Object.values(itemized).reduce(
      (sum, value) => sum + parseMoney(value),
      0,
    );
    return itemizedTotal + parseMoney(evenAmount);
  }, [evenAmount, itemized]);
  const receiptTotal = parseMoney(totalAmount);
  const splitDifference = receiptTotal - splitTotal;
  const selectedExpense = expenses.find((expense) => expense.id === selectedExpenseId);
  const activeEditPayerId = people.some((person) => person.id === editPayerId)
    ? editPayerId
    : (selectedExpense?.payerId ?? people[0]?.id ?? "");
  const activeEditEvenParticipantIds = useMemo(() => {
    const peopleIds = new Set(people.map((person) => person.id));
    const validIds = editEvenParticipantIds.filter((id) => peopleIds.has(id));
    return editEvenSelectionTouched
      ? validIds
      : (selectedExpense?.evenParticipantIds ?? []);
  }, [
    editEvenParticipantIds,
    editEvenSelectionTouched,
    people,
    selectedExpense?.evenParticipantIds,
  ]);
  const editSplitTotal = useMemo(() => {
    const itemizedTotal = Object.values(editItemized).reduce(
      (sum, value) => sum + parseMoney(value),
      0,
    );
    return itemizedTotal + parseMoney(editEvenAmount);
  }, [editEvenAmount, editItemized]);
  const editReceiptTotal = parseMoney(editTotalAmount);
  const editSplitDifference = editReceiptTotal - editSplitTotal;

  const loadTrip = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);

    try {
      const res = await fetch(`/api/splitwisdom/trips/${tripId}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as ApiResult;

      if (!res.ok || !data.trip) {
        throw new Error(data.error ?? "Could not load trip");
      }

      setTrip(data.trip);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load trip");
    } finally {
      setIsLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void loadTrip();
  }, [loadTrip]);

  const [currencyReady, setCurrencyReady] = useState(false);
  useEffect(() => {
    if (trip && !currencyReady) {
      setCurrency(trip.currency);
      setCurrencyReady(true);
    }
  }, [trip, currencyReady]);

  async function mutate(path: string, body?: unknown, method = "POST") {
    setIsSaving(true);
    setError("");

    try {
      const res = await fetch(path, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as ApiResult;

      if (!res.ok || !data.trip) {
        throw new Error(data.error ?? "Could not save");
      }

      setTrip(data.trip);
      return data.trip;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  async function addPerson() {
    const nextTrip = await mutate(`/api/splitwisdom/trips/${tripId}/people`, {
      name: newPerson,
    });
    if (nextTrip) setNewPerson("");
  }

  async function deletePerson(personId: string) {
    const person = peopleById[personId];
    if (!window.confirm(`Delete ${person?.name ?? "this person"}?`)) return;

    await mutate(
      `/api/splitwisdom/trips/${tripId}/people?personId=${encodeURIComponent(personId)}`,
      undefined,
      "DELETE",
    );
  }

  async function addExpense() {
    const itemizedCents = Object.fromEntries(
      Object.entries(itemized)
        .map(([personId, value]): [string, number] => [personId, parseMoney(value)])
        .filter(([, cents]) => cents > 0),
    );
    const nextTrip = await mutate(`/api/splitwisdom/trips/${tripId}/expenses`, {
      description,
      payerId: activePayerId,
      currency,
      amountCents: receiptTotal,
      itemizedCents,
      evenCents: parseMoney(evenAmount),
      evenParticipantIds: activeEvenParticipantIds,
    });

    if (nextTrip) {
      setDescription("");
      setTotalAmount("");
      setItemized({});
      setEvenAmount("");
      setEvenParticipantIds(nextTrip.people.map((person) => person.id));
      setEvenSelectionTouched(false);
    }
  }

  function openExpense(expense: SplitExpense) {
    setSelectedExpenseId(expense.id);
    setEditDescription(expense.description);
    setEditPayerId(expense.payerId);
    setEditCurrency(expense.currency);
    setEditTotalAmount(centsToInput(expense.originalAmountCents));
    setEditItemized(
      Object.fromEntries(
        Object.entries(expense.originalItemizedCents).map(([personId, cents]) => [
          personId,
          centsToInput(cents),
        ]),
      ),
    );
    setEditEvenAmount(centsToInput(expense.originalEvenCents));
    setEditEvenParticipantIds(expense.evenParticipantIds);
    setEditEvenSelectionTouched(true);
  }

  async function updateSelectedExpense() {
    if (!selectedExpense) return;

    const itemizedCents = Object.fromEntries(
      Object.entries(editItemized)
        .map(([personId, value]): [string, number] => [personId, parseMoney(value)])
        .filter(([, cents]) => cents > 0),
    );
    const nextTrip = await mutate(
      `/api/splitwisdom/trips/${tripId}/expenses`,
      {
        expenseId: selectedExpense.id,
        description: editDescription,
        payerId: activeEditPayerId,
        currency: editCurrency,
        amountCents: editReceiptTotal,
        itemizedCents,
        evenCents: parseMoney(editEvenAmount),
        evenParticipantIds: activeEditEvenParticipantIds,
      },
      "PATCH",
    );

    if (nextTrip) setSelectedExpenseId(null);
  }

  async function deleteExpense(expenseId: string) {
    const expense = expenses.find((expense) => expense.id === expenseId);
    if (!window.confirm(`Delete ${expense?.description ?? "this expense"}?`)) {
      return;
    }

    const nextTrip = await mutate(
      `/api/splitwisdom/trips/${tripId}/expenses?expenseId=${encodeURIComponent(expenseId)}`,
      undefined,
      "DELETE",
    );
    if (nextTrip) setSelectedExpenseId(null);
  }

  async function copyShareLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied("Link copied");
    window.setTimeout(() => setCopied(""), 1800);
  }

  async function copySummary() {
    const blurb = buildSummary(trip, settlements, peopleById);
    await navigator.clipboard.writeText(blurb);
    setCopied("Summary copied");
    window.setTimeout(() => setCopied(""), 1800);
  }

  if (isLoading) {
    return <Shell eyebrow="loading">Fetching the ledger...</Shell>;
  }

  if (!trip) {
    return <Shell eyebrow="not found">{error || "This trip does not exist."}</Shell>;
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-8">
        <header className="flex flex-col gap-4 border-b border-ink pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-ink-faint">
              Square Up
            </p>
            <h1 className="mt-3 font-display text-4xl font-light tracking-tight sm:text-6xl">
              {trip.title}
            </h1>
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-honey-deep">
              Squaring up in {CURRENCIES[tripCurrency].label} ({tripCurrency})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="pill-button" onClick={() => void copyShareLink()}>
              Copy link
            </button>
            <button className="pill-button" onClick={() => void loadTrip(true)}>
              Refresh
            </button>
            <button className="pill-button" onClick={() => setIsHistoryOpen(true)}>
              History
            </button>
          </div>
        </header>

        {error ? (
          <div className="mt-4 rounded-2xl border border-clay bg-paper-deep px-4 py-3 text-sm text-clay">
            {error}
          </div>
        ) : null}
        {copied ? (
          <div className="mt-4 rounded-2xl border-2 border-ink bg-honey-soft px-4 py-3 text-sm text-ink">
            {copied}
          </div>
        ) : null}

        <div className="grid gap-5 py-6 lg:grid-cols-[minmax(0,1fr)_390px]">
          <div className="space-y-5">
            <Panel title="People">
              <div className="flex gap-2">
                <input
                  value={newPerson}
                  onChange={(event) => setNewPerson(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void addPerson();
                  }}
                  placeholder="Add a person"
                  className="field"
                />
                <button
                  className="square-button"
                  disabled={isSaving}
                  onClick={() => void addPerson()}
                >
                  Add
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {people.map((person) => (
                  <span
                    key={person.id}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3 py-2 text-sm"
                  >
                    {person.name}
                    <button
                      className="text-ink-faint hover:text-clay"
                      onClick={() => void deletePerson(person.id)}
                      aria-label={`Delete ${person.name}`}
                    >
                      x
                    </button>
                  </span>
                ))}
                {!people.length ? (
                  <p className="text-sm text-ink-soft">
                    Add everyone first, then the expense form opens up.
                  </p>
                ) : null}
              </div>
            </Panel>

            <Panel title="Add Expense">
              <fieldset disabled={!people.length || isSaving} className="space-y-4">
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Dinner, train tickets, snacks..."
                  className="field"
                />
                <div className="grid gap-3 sm:grid-cols-[1fr_120px_180px]">
                  <MoneyInput value={totalAmount} onChange={setTotalAmount} />
                  <CurrencySelect
                    value={currency}
                    onChange={setCurrency}
                    tripCurrency={tripCurrency}
                  />
                  <select
                    value={activePayerId}
                    onChange={(event) => setPayerId(event.target.value)}
                    className="field"
                  >
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        Paid by {person.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-hidden rounded-2xl border border-line">
                  {people.map((person) => (
                    <MoneyRow
                      key={person.id}
                      label={person.name}
                      value={itemized[person.id] ?? ""}
                      onChange={(value) =>
                        setItemized((current) => ({
                          ...current,
                          [person.id]: value,
                        }))
                      }
                    />
                  ))}

                  <div className="border-t border-line bg-paper-deep p-3">
                    <MoneyRow
                      label="Split evenly"
                      value={evenAmount}
                      onChange={setEvenAmount}
                      flush
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      {people.map((person) => {
                        const checked = activeEvenParticipantIds.includes(person.id);
                        return (
                          <label
                            key={person.id}
                            className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper px-3 py-2 text-xs uppercase tracking-[0.12em]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) => {
                                setEvenSelectionTouched(true);
                                setEvenParticipantIds((current) =>
                                  event.target.checked
                                    ? Array.from(new Set([...current, person.id]))
                                    : current.filter((id) => id !== person.id),
                                );
                              }}
                            />
                            {person.name}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="font-mono text-sm text-ink-soft">
                    Receipt:{" "}
                    <span className="text-ink">
                      {formatMoney(receiptTotal, currency)}
                    </span>
                    {" / "}
                    split lines:{" "}
                    <span className="text-ink">
                      {formatMoney(splitTotal, currency)}
                    </span>
                    {receiptTotal > 0 && splitDifference !== 0 ? (
                      <span className="ml-2 text-clay">
                        ({splitDifference > 0 ? "missing" : "over by"}{" "}
                        {formatMoney(Math.abs(splitDifference), currency)})
                      </span>
                    ) : null}
                  </p>
                  <button
                    className="rounded-full border-2 border-ink bg-honey px-5 py-3 text-xs font-medium uppercase tracking-[0.18em] text-ink shadow-[3px_3px_0_#2b2a27] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => void addExpense()}
                    disabled={
                      !receiptTotal ||
                      splitTotal !== receiptTotal ||
                      !activePayerId ||
                      isSaving
                    }
                  >
                    Add to ledger
                  </button>
                </div>
              </fieldset>
            </Panel>

            <Panel
              title={
                <>
                  Ledger{" "}
                  <span className="font-mono normal-case tracking-normal">
                    {formatMoney(tripTotalCents, tripCurrency)}
                  </span>
                </>
              }
            >
              <div className="divide-y divide-line">
                {expenses.map((expense) => (
                  <ExpenseRow
                    key={expense.id}
                    expense={expense}
                    payer={peopleById[expense.payerId]}
                    tripCurrency={tripCurrency}
                    onOpen={() => openExpense(expense)}
                  />
                ))}
                {!expenses.length ? (
                  <p className="py-6 text-center text-sm text-ink-soft">
                    Expenses will stack up here.
                  </p>
                ) : null}
              </div>
            </Panel>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-5 lg:self-start">
            <Panel title="Balances">
              <div className="space-y-2">
                {balances.map((balance) => (
                  <div
                    key={balance.personId}
                    className="flex items-center justify-between rounded-2xl bg-paper px-4 py-3"
                  >
                    <span>{peopleById[balance.personId]?.name}</span>
                    <span className="font-mono text-sm">
                      {balance.cents === 0
                        ? formatMoney(0, tripCurrency)
                        : balance.cents > 0
                          ? `+${formatMoney(balance.cents, tripCurrency)}`
                          : formatMoney(balance.cents, tripCurrency)}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel
              title="Square Up"
              action={
                <button
                  className="text-ink-faint transition hover:text-ink"
                  onClick={() => void copySummary()}
                  aria-label="Copy Square Up summary"
                  title="Copy Square Up summary"
                >
                  <CopyIcon />
                </button>
              }
            >
              {settlements.length ? (
                <div className="space-y-3">
                  {settlements.map((settlement) => (
                    <div
                      key={`${settlement.fromId}-${settlement.toId}-${settlement.amountCents}`}
                      className="rounded-2xl border border-ink bg-paper p-4"
                    >
                      <p className="text-sm text-ink-soft">Pay</p>
                      <p className="mt-1 text-lg">
                        {peopleById[settlement.fromId]?.name} pays{" "}
                        {peopleById[settlement.toId]?.name}
                      </p>
                      <p className="mt-2 font-mono text-2xl">
                        {formatMoney(settlement.amountCents, tripCurrency)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-4 text-center text-sm leading-6 text-ink-soft">
                  Add expenses first, square up later.
                </p>
              )}
            </Panel>
            <p className="px-3 text-center text-xs leading-5 text-ink-faint">
              Questions? Email{" "}
              <a className="underline" href="mailto:help@onblank.space">
                help@onblank.space
              </a>
              .
            </p>
          </aside>
        </div>
        {selectedExpense ? (
          <ExpenseModal
            expense={selectedExpense}
            people={people}
            peopleById={peopleById}
            description={editDescription}
            payerId={activeEditPayerId}
            currency={editCurrency}
            tripCurrency={tripCurrency}
            totalAmount={editTotalAmount}
            itemized={editItemized}
            evenAmount={editEvenAmount}
            evenParticipantIds={activeEditEvenParticipantIds}
            receiptTotal={editReceiptTotal}
            splitTotal={editSplitTotal}
            splitDifference={editSplitDifference}
            isSaving={isSaving}
            onDescriptionChange={setEditDescription}
            onPayerChange={setEditPayerId}
            onCurrencyChange={setEditCurrency}
            onTotalChange={setEditTotalAmount}
            onItemizedChange={setEditItemized}
            onEvenAmountChange={setEditEvenAmount}
            onEvenParticipantsChange={(updater) => {
              setEditEvenSelectionTouched(true);
              setEditEvenParticipantIds(updater);
            }}
            onClose={() => setSelectedExpenseId(null)}
            onSave={() => void updateSelectedExpense()}
            onDelete={() => void deleteExpense(selectedExpense.id)}
          />
        ) : null}
        {isHistoryOpen ? (
          <HistoryModal history={history} onClose={() => setIsHistoryOpen(false)} />
        ) : null}
      </section>
    </main>
  );
}

function Shell({
  eyebrow,
  children,
}: {
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-5 text-ink">
      <div className="max-w-md rounded-3xl border border-ink bg-paper-deep p-7 shadow-[8px_8px_0_#2b2a27]">
        <p className="text-xs uppercase tracking-[0.22em] text-honey-deep">
          {eyebrow}
        </p>
        <p className="mt-4 text-lg">{children}</p>
      </div>
    </main>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-line bg-paper-deep p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xs uppercase tracking-[0.2em] text-ink-faint">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CopyIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function MoneyInput({
  value,
  onChange,
  placeholder = "0.00",
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-ink-faint">
        $
      </span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`field pl-7 font-mono ${className}`.trim()}
      />
    </div>
  );
}

function MoneyRow({
  label,
  value,
  onChange,
  flush = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  flush?: boolean;
}) {
  return (
    <div
      className={
        flush
          ? "grid grid-cols-[1fr_120px] items-center gap-3"
          : "grid grid-cols-[1fr_120px] items-center gap-3 border-b border-line bg-paper px-3 py-3 last:border-b-0"
      }
    >
      <span className="text-sm">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-ink-faint">
          $
        </span>
        <input
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="0.00"
          className="w-full rounded-xl border border-line bg-paper py-2 pl-7 pr-3 text-right font-mono text-sm outline-none transition focus:border-ink"
        />
      </div>
    </div>
  );
}

function ExpenseRow({
  expense,
  payer,
  tripCurrency,
  onOpen,
}: {
  expense: SplitExpense;
  payer?: SplitPerson;
  tripCurrency: CurrencyCode;
  onOpen: () => void;
}) {
  const isForeign = expense.currency !== tripCurrency;
  return (
    <button
      type="button"
      className="flex w-full items-start justify-between gap-4 py-4 text-left transition hover:translate-x-1"
      onClick={onOpen}
    >
      <div>
        <p className="font-medium">{expense.description}</p>
        <p className="mt-1 text-sm text-ink-soft">
          {payer?.name ?? "Someone"} paid{" "}
          {formatMoney(expense.originalAmountCents, expense.currency)}
          {isForeign ? ` ${expense.currency}` : ""}
        </p>
      </div>
      {isForeign ? (
        <span className="mt-1 shrink-0 font-mono text-xs text-ink-faint">
          ≈ {formatMoney(expense.amountCents, tripCurrency)}
        </span>
      ) : (
        <span aria-hidden="true" />
      )}
    </button>
  );
}

function CurrencySelect({
  value,
  onChange,
  tripCurrency,
  disabled = false,
}: {
  value: CurrencyCode;
  onChange: (value: CurrencyCode) => void;
  tripCurrency: CurrencyCode;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as CurrencyCode)}
      className="field"
      aria-label="Expense currency"
    >
      {CURRENCY_CODES.map((code) => (
        <option key={code} value={code}>
          {code}
          {code === tripCurrency ? " (trip)" : ""}
        </option>
      ))}
    </select>
  );
}

function ExpenseModal({
  expense,
  people,
  peopleById,
  description,
  payerId,
  currency,
  tripCurrency,
  totalAmount,
  itemized,
  evenAmount,
  evenParticipantIds,
  receiptTotal,
  splitTotal,
  splitDifference,
  isSaving,
  onDescriptionChange,
  onPayerChange,
  onCurrencyChange,
  onTotalChange,
  onItemizedChange,
  onEvenAmountChange,
  onEvenParticipantsChange,
  onClose,
  onSave,
  onDelete,
}: {
  expense: SplitExpense;
  people: SplitPerson[];
  peopleById: Record<string, SplitPerson>;
  description: string;
  payerId: string;
  currency: CurrencyCode;
  tripCurrency: CurrencyCode;
  totalAmount: string;
  itemized: Record<string, string>;
  evenAmount: string;
  evenParticipantIds: string[];
  receiptTotal: number;
  splitTotal: number;
  splitDifference: number;
  isSaving: boolean;
  onDescriptionChange: (value: string) => void;
  onPayerChange: (value: string) => void;
  onCurrencyChange: (value: CurrencyCode) => void;
  onTotalChange: (value: string) => void;
  onItemizedChange: (value: Record<string, string>) => void;
  onEvenAmountChange: (value: string) => void;
  onEvenParticipantsChange: (value: string[]) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink/30 px-4 py-6 backdrop-blur-sm">
      <div className="mx-auto max-w-2xl rounded-3xl border-2 border-ink bg-paper p-4 shadow-[10px_10px_0_#2b2a27] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-honey-deep">
              Expense detail
            </p>
            <h2 className="mt-2 font-display text-3xl font-light">
              {expense.description}
            </h2>
          </div>
          <button className="pill-button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <input
            value={description}
            onChange={(event) => onDescriptionChange(event.target.value)}
            className="field"
            placeholder="Description"
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_120px_180px]">
            <MoneyInput value={totalAmount} onChange={onTotalChange} />
            <CurrencySelect
              value={currency}
              onChange={onCurrencyChange}
              tripCurrency={tripCurrency}
            />
            <select
              value={payerId}
              onChange={(event) => onPayerChange(event.target.value)}
              className="field"
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  Paid by {person.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border-2 border-ink bg-paper-deep p-4">
            <p className="mb-3 text-xs uppercase tracking-[0.18em] text-ink-faint">
              How it was split
            </p>
            <div className="overflow-hidden rounded-2xl border border-line">
              {people.map((person) => (
                <MoneyRow
                  key={person.id}
                  label={person.name}
                  value={itemized[person.id] ?? ""}
                  onChange={(value) =>
                    onItemizedChange({
                      ...itemized,
                      [person.id]: value,
                    })
                  }
                />
              ))}
              <div className="border-t border-line bg-paper-deep p-3">
                <MoneyRow
                  label="Split evenly"
                  value={evenAmount}
                  onChange={onEvenAmountChange}
                  flush
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  {people.map((person) => {
                    const checked = evenParticipantIds.includes(person.id);
                    return (
                      <label
                        key={person.id}
                        className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper px-3 py-2 text-xs uppercase tracking-[0.12em]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) =>
                            onEvenParticipantsChange(
                              event.target.checked
                                ? Array.from(new Set([...evenParticipantIds, person.id]))
                                : evenParticipantIds.filter((id) => id !== person.id),
                            )
                          }
                        />
                        {person.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <p className="mt-3 font-mono text-sm text-ink-soft">
              Receipt:{" "}
              <span className="text-ink">
                {formatMoney(receiptTotal, currency)}
              </span>
              {" / "}
              split lines:{" "}
              <span className="text-ink">
                {formatMoney(splitTotal, currency)}
              </span>
              {receiptTotal > 0 && splitDifference !== 0 ? (
                <span className="ml-2 text-clay">
                  ({splitDifference > 0 ? "missing" : "over by"}{" "}
                  {formatMoney(Math.abs(splitDifference), currency)})
                </span>
              ) : null}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-paper-deep p-4">
            <p className="text-sm text-ink-soft">
              Originally paid by {peopleById[expense.payerId]?.name ?? "Someone"} for{" "}
              {formatMoney(expense.originalAmountCents, expense.currency)}{" "}
              {expense.currency}
              {expense.currency !== tripCurrency
                ? ` (locked at ${formatMoney(
                    expense.amountCents,
                    tripCurrency,
                  )} ${tripCurrency}, rate ${expense.exchangeRate.toFixed(4)})`
                : ""}
              .
            </p>
            {expense.currency !== tripCurrency ? (
              <p className="mt-2 text-xs leading-5 text-ink-faint">
                Saving with a different currency or amount re-fetches today&apos;s
                rate and re-locks it.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 border-t-2 border-ink pt-4 sm:flex-row sm:items-center sm:justify-between">
            <button
              className="rounded-full border-2 border-clay px-5 py-3 text-xs font-medium uppercase tracking-[0.18em] text-clay transition hover:bg-clay hover:text-paper"
              onClick={onDelete}
              disabled={isSaving}
            >
              Delete expense
            </button>
            <button
              className="rounded-full border-2 border-ink bg-honey px-5 py-3 text-xs font-medium uppercase tracking-[0.18em] text-ink shadow-[3px_3px_0_#2b2a27] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onSave}
              disabled={
                isSaving ||
                !receiptTotal ||
                receiptTotal !== splitTotal ||
                !payerId
              }
            >
              Save changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function HistoryModal({
  history,
  onClose,
}: {
  history: SplitHistoryEvent[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink/30 px-4 py-6 backdrop-blur-sm">
      <div className="mx-auto max-w-xl rounded-3xl border-2 border-ink bg-paper p-4 shadow-[10px_10px_0_#2b2a27] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-honey-deep">
              Audit log
            </p>
            <h2 className="mt-2 font-display text-3xl font-light">History</h2>
          </div>
          <button className="pill-button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="mt-5 max-h-[65vh] overflow-y-auto pr-1">
          {history.length ? (
            <ol className="space-y-3">
              {history.map((event) => (
                <li
                  key={event.id}
                  className="rounded-2xl border border-line bg-paper-deep p-4"
                >
                  <p className="text-sm text-ink">{event.message}</p>
                  <p className="mt-2 font-mono text-xs text-ink-faint">
                    {formatHistoryDate(event.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-2xl border border-line bg-paper-deep p-4 text-sm leading-6 text-ink-soft">
              No history yet. New changes from here on out will show up in this
              read-only log.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function parseMoney(value: string) {
  const clean = value.trim().replace(/[$,\s]/g, "");
  if (!clean) return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return 0;

  const [dollars, cents = ""] = clean.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

function centsToInput(cents: number) {
  return (cents / 100).toFixed(2);
}

function formatHistoryDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function buildSummary(
  trip: SplitTrip | null,
  settlements: ReturnType<typeof simplifySettlements>,
  peopleById: Record<string, SplitPerson>,
) {
  if (!trip) return "";

  if (!settlements.length) {
    return `Square Up summary for ${trip.title}\n\nEveryone is settled.`;
  }

  return [
    `Square Up summary for ${trip.title}`,
    "",
    ...settlements.map(
      (settlement) =>
        `${peopleById[settlement.fromId]?.name} pays ${
          peopleById[settlement.toId]?.name
        } ${formatMoney(settlement.amountCents, trip.currency)}.`,
    ),
  ].join("\n");
}
