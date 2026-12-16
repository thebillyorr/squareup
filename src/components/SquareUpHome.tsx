"use client";

import { useState } from "react";

export function SquareUpHome() {
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState("");

  async function createTrip() {
    setIsCreating(true);
    setError("");

    try {
      const res = await fetch("/api/squareup/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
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
        <header className="border-b border-ink pb-4">
          <p className="font-display text-lg tracking-tight">Square Up</p>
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

        <p className="mt-auto border-t border-line pt-4 text-sm text-ink-faint">
          Made by{" "}
          <a
            href="https://www.thebillyorr.com"
            className="text-honey-deep no-underline transition hover:text-ink"
          >
            Billy Orr
          </a>
        </p>
      </section>
    </main>
  );
}
