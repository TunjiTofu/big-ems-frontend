import type { Metadata } from "next";
import { formatDate, formatDateRange, formatDateTime, formatMoney } from "@/lib/format";
import { MockApiCheck } from "./mock-api-check";

export const metadata: Metadata = { title: "Design tokens" };

const COLOURS = [
  { name: "Navy", className: "bg-navy", use: "Sidebar, headings" },
  { name: "Primary", className: "bg-primary", use: "Buttons, links, focus ring" },
  { name: "Sky", className: "bg-sky", use: "Active marker on navy" },
  { name: "Your turn", className: "bg-your-turn", use: "Waiting on you, nothing else" },
  { name: "Background", className: "bg-background", use: "Page background" },
  { name: "Surface", className: "bg-card", use: "Cards, tables, forms" },
  { name: "Border", className: "bg-border", use: "Dividers, card edges" },
  { name: "Input border", className: "bg-input", use: "Input edges" },
];

const TONES = [
  { name: "Neutral", className: "bg-neutral text-neutral-foreground", example: "Draft" },
  { name: "Progress", className: "bg-progress text-progress-foreground", example: "Awaiting approval" },
  { name: "Your turn", className: "bg-your-turn text-your-turn-foreground", example: "Your turn" },
  { name: "Success", className: "bg-success text-success-foreground", example: "Approved" },
  { name: "Warning", className: "bg-warning text-warning-foreground", example: "Returned" },
  { name: "Danger", className: "bg-danger text-danger-foreground", example: "Declined" },
];

const FORMATS = [
  ["Money", formatMoney(305_000_00)],
  ["Money with kobo", formatMoney(305_000_50)],
  ["Date", formatDate("2027-01-11")],
  ["Date range", formatDateRange("2027-01-11", "2027-01-22")],
  ["Date and time, West Africa Time", formatDateTime("2027-01-11T13:05:00Z")],
];

const CARD = "flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5";

export default function TokensPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 p-4 sm:p-6">
      <h1 className="type-page-title">Design tokens</h1>

      <section className={CARD} aria-labelledby="colours">
        <h2 id="colours" className="type-section-title">Colours</h2>
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {COLOURS.map((colour) => (
            <li key={colour.name}>
              <div className={`mb-2 h-12 rounded-md border ${colour.className}`} />
              <p className="font-medium">{colour.name}</p>
              <p className="type-small text-muted-foreground">{colour.use}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={CARD} aria-labelledby="tones">
        <h2 id="tones" className="type-section-title">Status tones</h2>
        <ul className="flex flex-wrap gap-3">
          {TONES.map((tone) => (
            <li key={tone.name} className={`type-small rounded-sm px-2 py-1 font-medium ${tone.className}`}>
              {tone.example}
            </li>
          ))}
        </ul>
      </section>

      <section className={CARD} aria-labelledby="type">
        <h2 id="type" className="type-section-title">Type</h2>
        <p className="type-page-title">Page title 24/32</p>
        <p className="type-section-title">Section title 18/28</p>
        <p>Body text, 16/24 on phones and 14/20 on larger screens</p>
        <p className="type-small text-muted-foreground">Small text 13/18</p>
      </section>

      <section className={CARD} aria-labelledby="formats">
        <h2 id="formats" className="type-section-title">Formats</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
          {FORMATS.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={CARD} aria-labelledby="mock-api">
        <h2 id="mock-api" className="type-section-title">Mock API</h2>
        <MockApiCheck />
      </section>
    </main>
  );
}
