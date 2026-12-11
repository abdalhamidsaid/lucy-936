# مصاريف — the expense, income and accounts API

The board keeps this ledger in its own Mongo document (`_id: "ledger"`), separate from the board
document, so a board save or a Lucy sync can never touch a recorded entry.

## Auth

Header `x-api-key`. Accepted keys: `EXPENSES_API_KEY` (its own secret, revocable on its own) or the
general `LUCY_API_KEY`. The key itself is not in this file and never goes into the repo: it is one of the board's
deployment environment variables (`EXPENSES_API_KEY`).

## POST /api/expenses/ingest — record one entry

Idempotent on `externalId`: a retry returns `duplicate: true` with the same totals and books nothing
twice. A retry that carries a different amount for the same id returns `conflict: true` and the first
booking stands.

Expense:

```json
{
  "externalId": "wa-3EB0A1F2",
  "amount": 250,
  "category": "food",
  "source": "chat",
  "date": "2026-12-11",
  "note": "قهوة مع أمير",
  "merchant": "Costa",
  "account": "كاش في البيت",
  "receiptUrl": "https://..."
}
```

- `category`: a category id or its Arabic name. Categories are rows the user creates on the board —
  nothing is built in, so this list is whatever that account has. An unknown value returns 400 with the
  current list in `categories`.
- `source`: how it was captured — `manual` | `chat` | `receipt`. Defaults to `chat`.
- `date`: `YYYY-MM-DD` in the board's timezone. Omit for today.
- `account`: optional account id or name. The account's balance moves with the entry.
- `receiptUrl`: optional link to a receipt image.

Income:

```json
{
  "type": "income",
  "externalId": "wa-3EB0A1F3",
  "amount": 22000,
  "source": "salary",
  "date": "2026-12-01",
  "note": "راتب ديسمبر",
  "account": "كاش في البيت"
}
```

- `source` for income is an income source id or name — also user rows. An unknown value returns 400
  with the current list in `sources`.

## The month has two numbers: paid and still due

A monthly fixed item is an **obligation**, not a payment. It sits in the month as مستحق (due) and is
**not** inside `monthTotal`, the charts, the category totals or the limit percentage. It becomes an
expense — with the date it was paid — only when it is marked paid. Fixed items come in two shapes:

- a set amount (rent, dogs, church, mother): due every month for that amount;
- a variable amount (water, electricity, services): due with **no** amount, and it takes the bill
  amount when the bill is entered.

Mark a due item paid:

```json
{
  "type": "due-paid",
  "externalId": "wa-9F21C0",
  "recurringId": "rec-…",
  "amount": 1240,
  "date": "2026-12-11",
  "account": "كاش"
}
```

- `recurringId` or `name` picks the item (id, exact name, or the name without spaces).
- `amount` is required only for a variable item or one whose amount is not set; otherwise the item's
  own amount is used. Never send a guessed amount for a fixed item.
- `month` (`YYYY-MM`) defaults to the month of `date`; a fixed item can be paid once per month.
- Idempotent on `externalId`, and a second payment for the same month returns `duplicate: true`
  instead of booking twice.

Undo it:

```json
{ "type": "due-unpay", "externalId": "wa-9F21C1", "recurringId": "rec-…", "month": "2026-12" }
```

Response (both types):

```json
{
  "ok": true,
  "type": "expense",
  "duplicate": false,
  "expense": { "id": "e-…", "externalId": "wa-3EB0A1F2", "amount": 250, "currency": "EGP",
               "date": "2026-12-11", "category": "food", "note": "…", "merchant": "Costa",
               "source": "chat", "accountId": "a-…", "createdAt": "…" },
  "category": { "id": "food", "name": "أكل وبيت", "monthTotal": 250,
                "limit": null, "remaining": null, "pct": null, "warning": null },
  "account": { "id": "a-…", "name": "كاش في البيت", "kind": "cash", "balance": 25000, "available": null },
  "month": "2026-12",
  "monthTotal": 10250,
  "monthIncome": 23500,
  "gap": 13250,
  "monthlyLimit": 11500,
  "monthlyRemaining": 1250,
  "monthlyPct": 89.1,
  "warning": "ok",
  "categoryWarnings": [],
  "dueTotal": 16000,
  "dueCount": 7,
  "dueUnknown": 3,
  "due": [
    { "recurringId": "rec-…", "name": "إيجار الشقة", "amount": 6000, "variable": false,
      "dueDate": "2026-12-01", "paid": false, "paidAt": null }
  ],
  "cash": 25000,
  "cardsOwed": 5000,
  "currency": "EGP"
}
```

`dueTotal` counts only due items whose amount is known; `dueUnknown` counts the variable ones still
waiting for a bill. `monthTotal` never includes either.

`warning` is `null` when no monthly limit is set, otherwise `ok` | `warn` (≥70%) | `high` (≥90%) |
`over` (≥100%). `monthlyRemaining` and `category.remaining` are `null` when the matching limit is
unset — the board never invents a limit.

## GET /api/expenses/ingest

The same numbers without writing anything: `month`, `monthTotal`, `monthIncome`, `gap`,
`monthlyLimit`, `monthlyRemaining`, `monthlyPct`, `warning`, `categories[]`, `incomeSources[]`,
`dueTotal`, `dueCount`, `dueUnknown`, `due[]`, `cash`, `cardsOwed`, `nextDue`, `count`,
`incomeCount`. Optional `?month=YYYY-MM`.

## Card data

No card number, expiry or CVV is accepted or stored anywhere. An account is a name, a kind, the amount
he states, and for a card an optional limit and due date. Any 13–19 digit run in a note, merchant or
name is redacted before it reaches storage.

## Board session routes (for the UI, not for agents)

- `GET /api/expenses` — the whole ledger plus the month summary and account view.
- `POST /api/expenses` — `action`: `add`, `delete`, `income-add`, `income-update`, `income-delete`,
  `source`, `limit`, `recurring` (`op`: `add` | `update` | `delete`; `variable: true` for a
  bill-driven item, `day: null` when the due day is not set), `due-paid`, `due-unpay`, `due-bill`
  (enter a bill amount without paying), `goal`, `category` (`op`: `add` | `rename` | `delete`),
  `account` (`op`: `add` | `balance` | `update` | `delete`). Session cookie `lb_session` required.

