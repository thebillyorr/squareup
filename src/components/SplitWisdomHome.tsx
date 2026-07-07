"use client";

import { useState } from "react";
import {
  CURRENCIES,
  CURRENCY_CODES,
  DEFAULT_CURRENCY,
  type CurrencyCode,
} from "@/lib/splitwisdom/currency";

export function SplitWisdomHome() {
  const [title, setTitle] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState("");

  async function createTrip() {
    setIsCreating(true);
    setError("");

    try {
      const res = await fetch("/api/splitwisdom/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, currency }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error ?? "Could not create trip");

      window.location.href = `/t/${data.trip.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create trip");
      setIsCreating(false);
    }
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between border-b border-ink pb-4">
          <a
            href="https://onblank.space"
            className="font-display text-lg tracking-tight"
          >
            on blank space
          </a>
          <span className="text-xs uppercase tracking-[0.22em] text-ink-faint">
            Square Up
          </span>
        </header>

        <div className="grid flex-1 items-center gap-10 py-14 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="mb-4 text-xs uppercase tracking-[0.22em] text-honey-deep">
              no accounts, just the link
            </p>
            <h1 className="font-display text-5xl font-light leading-[0.95] tracking-tight sm:text-7xl">
              Square up.
              <br />
              Keep the peace.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-ink-soft">
              A tiny shared ledger for group expenses. Add people, log what was
              paid, then settle everything with the fewest payments.
            </p>
          </div>

          <div className="rounded-3xl border-2 border-ink bg-paper-deep p-5 shadow-[8px_8px_0_#2b2a27] sm:p-7">
            <label className="text-xs uppercase tracking-[0.2em] text-ink-faint">
              What is this for?
            </label>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void createTrip();
              }}
              placeholder="Dinner with friends, Japan trip, weekend away..."
              className="mt-3 w-full rounded-2xl border-2 border-ink bg-paper px-4 py-3 text-base outline-none transition focus:bg-honey-soft"
            />

            <label className="mt-5 block text-xs uppercase tracking-[0.2em] text-ink-faint">
              Currency to square up in
            </label>
            <select
              value={currency}
              onChange={(event) =>
                setCurrency(event.target.value as CurrencyCode)
              }
              className="mt-3 w-full rounded-2xl border-2 border-ink bg-paper px-4 py-3 text-base outline-none transition focus:bg-honey-soft"
            >
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code}>
                  {code} · {CURRENCIES[code].label} ({CURRENCIES[code].symbol})
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-5 text-ink-faint">
              Don&apos;t worry — you can still add expenses in any currency. This
              is just the one everything gets shown in when you settle up. Pick
              the one you use most.
            </p>

            {error ? <p className="mt-3 text-sm text-clay">{error}</p> : null}
            <button
              onClick={() => void createTrip()}
              disabled={isCreating}
              className="mt-5 w-full rounded-full border-2 border-ink bg-honey px-5 py-3 text-sm font-medium uppercase tracking-[0.18em] text-ink shadow-[4px_4px_0_#2b2a27] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isCreating ? "Creating..." : "Start splitting"}
            </button>
            <p className="mt-4 text-sm leading-6 text-ink-soft">
              Anyone with the link can add people and expenses. No sign-in, no
              roles, no pretending this needs to be heavier than it is.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
