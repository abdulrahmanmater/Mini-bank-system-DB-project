import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";

import pool from "../src/config/database";
import { UserRole } from "../src/constants/status";
import { authorize } from "../src/middlewares/authorize.middleware";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { NotFoundError } from "../src/errors/not-found-error";
import { listJournalEntries } from "../src/repositories/journal-entries.repository";
import { getJournalEntry } from "../src/repositories/journal-entries.repository";
import { listJournalEntries as listJournalEntriesService } from "../src/services/journal-entries.service";
import { getJournalEntry as getJournalEntryService } from "../src/services/journal-entries.service";
import { listJournalEntriesHandler } from "../src/controllers/journal-entries.controller";
import { getJournalEntryHandler } from "../src/controllers/journal-entries.controller";
import { listJournalEntriesSchema } from "../src/validators/journal-entries.validator";
import { getJournalEntrySchema } from "../src/validators/journal-entries.validator";

interface QueryCall {
  text: string;
  params: unknown[] | undefined;
}

type ResponseQueue = Array<{ rows: unknown[]; rowCount?: number }>;

const withPoolQuery = async (
  responses: ResponseQueue,
  run: (calls: QueryCall[]) => Promise<void>,
): Promise<void> => {
  const originalQuery = pool.query;
  const calls: QueryCall[] = [];
  let callIndex = 0;

  (
    pool as unknown as {
      query: (
        text: string,
        params?: unknown[],
      ) => Promise<{ rows: unknown[]; rowCount?: number }>;
    }
  ).query = async (text, params) => {
    calls.push({ text, params });
    const response = responses[callIndex] ?? { rows: [], rowCount: 0 };
    callIndex += 1;
    return response;
  };

  try {
    await run(calls);
  } finally {
    (pool as unknown as { query: typeof originalQuery }).query = originalQuery;
  }
};

const mockRes = () => {
  const res: any = {};
  let statusCode = 0;
  res.status = (code: number) => {
    statusCode = code;
    return res;
  };
  res.json = (body: unknown) => {
    res.body = body;
    return res;
  };
  return { res, statusCode: () => statusCode };
};

const fixedDate = new Date("2026-12-18T10:00:00Z");

const listItemResponses = [
  { rows: [{ total_items: 2 }] },
  {
    rows: [
      {
        journal_entry_id: "1",
        transaction_id: "10",
        transaction_type: "DEPOSIT",
        transaction_status: "COMPLETED",
        transaction_amount: "1000.00",
        fee_amount: "0.00",
        description: "Cash deposit",
        entry_date: fixedDate,
        total_debit: "1000.00",
        total_credit: "1000.00",
        line_count: 2,
      },
      {
        journal_entry_id: "2",
        transaction_id: "11",
        transaction_type: "WITHDRAWAL",
        transaction_status: "COMPLETED",
        transaction_amount: "110.00",
        fee_amount: "10.00",
        description: "Cash withdrawal",
        entry_date: fixedDate,
        total_debit: "110.00",
        total_credit: "110.00",
        line_count: 3,
      },
    ],
  },
];

test("repository list: queries count then items with no parameters when filters are absent", async () => {
  await withPoolQuery(listItemResponses, async (calls) => {
    const { items, totalItems } = await listJournalEntries({
      transactionId: null,
      transactionType: null,
      from: null,
      to: null,
      limit: 20,
      offset: 0,
      order: "desc",
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].params.length, 4);
    assert.equal(calls[0].params[0], null);
    assert.equal(calls[0].params[1], null);
    assert.equal(calls[0].params[2], null);
    assert.equal(calls[0].params[3], null);
    assert.ok(calls[0].text.includes("COUNT(*)"));
    assert.equal(totalItems, 2);

    assert.ok(calls[1].text.includes("FROM journal_entries AS je"));
    assert.ok(calls[1].text.includes("INNER JOIN transactions AS t"));
    assert.ok(calls[1].text.includes("INNER JOIN transaction_types AS tt"));
    assert.ok(calls[1].text.includes("LEFT JOIN"));
    assert.ok(
      calls[1].text.includes("GROUP BY journal_entry_id"),
      "line aggregates grouped by journal entry to avoid duplication",
    );
    assert.ok(calls[1].text.includes("LIMIT $6 OFFSET $7"));
    assert.equal(calls[1].params[5], 20);
    assert.equal(calls[1].params[6], 0);
    assert.equal(calls[1].params[4], "desc");

    assert.equal(items.length, 2);
    assert.equal(typeof items[0].journal_entry_id, "string");
    assert.equal(items[0].journal_entry_id, "1");
    assert.equal(typeof items[0].transaction_id, "string");
    assert.equal(items[0].transaction_id, "10");
    assert.equal(items[0].transaction_type, "DEPOSIT");
    assert.equal(items[0].transaction_status, "COMPLETED");
    assert.equal(typeof items[0].transaction_amount, "string");
    assert.equal(items[0].transaction_amount, "1000.00");
    assert.equal(typeof items[0].fee_amount, "string");
    assert.equal(items[0].fee_amount, "0.00");
    assert.equal(items[0].description, "Cash deposit");
    assert.equal(items[0].entry_date.getTime(), fixedDate.getTime());
    assert.equal(typeof items[0].total_debit, "string");
    assert.equal(items[0].total_debit, "1000.00");
    assert.equal(typeof items[0].total_credit, "string");
    assert.equal(items[0].total_credit, "1000.00");
    assert.equal(items[0].line_count, 2);

    assert.equal(items[1].journal_entry_id, "2");
    assert.equal(items[1].line_count, 3);
    assert.equal(items[1].transaction_type, "WITHDRAWAL");

    assert.notEqual(typeof items[0].transaction_amount, "number");
    assert.notEqual(typeof items[0].fee_amount, "number");
    assert.notEqual(typeof items[0].total_debit, "number");
    assert.notEqual(typeof items[0].total_credit, "number");
  });
});

test("repository list: applies transaction_id, transaction_type, and date range filters", async () => {
  await withPoolQuery(listItemResponses, async (calls) => {
    await listJournalEntries({
      transactionId: "10",
      transactionType: "DEPOSIT",
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-31T23:59:59Z",
      limit: 10,
      offset: 0,
      order: "asc",
    });

    assert.equal(calls[1].params[0], "10");
    assert.equal(calls[1].params[1], "DEPOSIT");
    assert.equal(calls[1].params[2], "2026-12-01T00:00:00Z");
    assert.equal(calls[1].params[3], "2026-12-31T23:59:59Z");
    assert.equal(calls[1].params[4], "asc");
    assert.equal(calls[1].params[5], 10);
    assert.equal(calls[1].params[6], 0);
    assert.ok(calls[1].text.includes("ORDER BY"));
  });
});

test("repository list: empty results return zero items and zero total", async () => {
  await withPoolQuery(
    [{ rows: [{ total_items: 0 }] }, { rows: [] }],
    async () => {
      const { items, totalItems } = await listJournalEntries({
        transactionId: null,
        transactionType: null,
        from: null,
        to: null,
        limit: 20,
        offset: 0,
        order: "desc",
      });

      assert.equal(totalItems, 0);
      assert.equal(items.length, 0);
    },
  );
});

test("repository detail: returns header and all journal lines for an existing entry", async () => {
  const detailResponses = [
    {
      rows: [
        {
          journal_entry_id: "1",
          transaction_id: "10",
          transaction_type: "TRANSFER",
          transaction_status: "COMPLETED",
          transaction_amount: "510.00",
          fee_amount: "10.00",
          description: "Internal transfer",
          entry_date: fixedDate,
          total_debit: "510.00",
          total_credit: "510.00",
          line_count: 3,
        },
      ],
    },
    {
      rows: [
        {
          journal_entry_line_id: "101",
          ledger_account_id: "1",
          account_code: "2000",
          account_name: "Customer Deposits",
          account_category: "LIABILITY",
          bank_account_id: "200",
          debit: "510.00",
          credit: "0.00",
        },
        {
          journal_entry_line_id: "102",
          ledger_account_id: "2",
          account_code: "2000",
          account_name: "Customer Deposits",
          account_category: "LIABILITY",
          bank_account_id: "300",
          debit: "0.00",
          credit: "500.00",
        },
        {
          journal_entry_line_id: "103",
          ledger_account_id: "3",
          account_code: "4000",
          account_name: "Transfer Fee Revenue",
          account_category: "REVENUE",
          bank_account_id: null,
          debit: "0.00",
          credit: "10.00",
        },
      ],
    },
  ];

  await withPoolQuery(detailResponses, async (calls) => {
    const result = await getJournalEntry("1");

    assert.equal(calls.length, 2);
    assert.equal(calls[0].params[0], "1");
    assert.ok(calls[0].text.includes("WHERE je.journal_entry_id = $1::bigint"));
    assert.equal(calls[1].params[0], "1");
    assert.ok(
      calls[1].text.includes("FROM journal_entry_lines AS jel"),
    );
    assert.ok(calls[1].text.includes("INNER JOIN ledger_accounts AS la"));

    assert.equal(result.journal_entry.journal_entry_id, "1");
    assert.equal(result.journal_entry.transaction_id, "10");
    assert.equal(result.journal_entry.transaction_type, "TRANSFER");
    assert.equal(result.journal_entry.transaction_status, "COMPLETED");
    assert.equal(result.journal_entry.transaction_amount, "510.00");
    assert.equal(result.journal_entry.fee_amount, "10.00");
    assert.equal(result.journal_entry.total_debit, "510.00");
    assert.equal(result.journal_entry.total_credit, "510.00");
    assert.equal(result.journal_entry.line_count, 3);

    assert.equal(result.lines.length, 3);
    assert.equal(typeof result.lines[0].journal_entry_line_id, "string");
    assert.equal(result.lines[0].journal_entry_line_id, "101");
    assert.equal(typeof result.lines[0].ledger_account_id, "string");
    assert.equal(result.lines[0].ledger_account_id, "1");
    assert.equal(result.lines[0].account_code, "2000");
    assert.equal(result.lines[0].account_name, "Customer Deposits");
    assert.equal(result.lines[0].account_category, "LIABILITY");
    assert.equal(result.lines[0].bank_account_id, "200");
    assert.equal(result.lines[0].debit, "510.00");
    assert.equal(result.lines[0].credit, "0.00");

    assert.equal(result.lines[1].bank_account_id, "300");
    assert.equal(result.lines[1].credit, "500.00");

    assert.equal(result.lines[2].bank_account_id, null);
    assert.equal(result.lines[2].account_code, "4000");
    assert.equal(result.lines[2].debit, "0.00");
    assert.equal(result.lines[2].credit, "10.00");

    assert.notEqual(typeof result.lines[0].debit, "number");
    assert.notEqual(typeof result.lines[0].credit, "number");
  });
});

test("repository detail: missing journal entry returns null header and no lines", async () => {
  await withPoolQuery(
    [{ rows: [] }, { rows: [] }],
    async () => {
      const result = await getJournalEntry("999999");

      assert.equal(result.journal_entry, null);
      assert.equal(result.lines.length, 0);
    },
  );
});

test("listJournalEntriesSchema: accepts a valid filtered query", () => {
  const result = listJournalEntriesSchema.safeParse({
    query: {
      transaction_id: "10",
      transaction_type: "DEPOSIT",
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-31T23:59:59Z",
      page: 2,
      page_size: 50,
      order: "asc",
    },
  });

  assert.equal(result.success, true);
});

test("listJournalEntriesSchema: rejects invalid order and requires positive BIGINT ids", () => {
  const badOrder = listJournalEntriesSchema.safeParse({
    query: { order: "invalid" as any },
  });
  assert.equal(badOrder.success, false);

  const badId = listJournalEntriesSchema.safeParse({
    query: { transaction_id: "abc" },
  });
  assert.equal(badId.success, false);

  const fromAfterTo = listJournalEntriesSchema.safeParse({
    query: { from: "2026-12-31T00:00:00Z", to: "2026-12-01T00:00:00Z" },
  });
  assert.equal(fromAfterTo.success, false);
});

test("getJournalEntrySchema: accepts a valid journal entry ID", () => {
  const result = getJournalEntrySchema.safeParse({
    params: { journal_entry_id: "1" },
  });
  assert.equal(result.success, true);
});

test("getJournalEntrySchema: rejects non-numeric and zero journal entry IDs", () => {
  assert.equal(
    getJournalEntrySchema.safeParse({ params: { journal_entry_id: "abc" } })
      .success,
    false,
  );
  assert.equal(
    getJournalEntrySchema.safeParse({ params: { journal_entry_id: "0" } })
      .success,
    false,
  );
  assert.equal(
    getJournalEntrySchema.safeParse({ params: { journal_entry_id: "-1" } })
      .success,
    false,
  );
});

test("service list: returns items under data with pagination envelope", async () => {
  await withPoolQuery(listItemResponses, async () => {
    const result = await listJournalEntriesService({
      transaction_id: null,
      transaction_type: null,
      from: null,
      to: null,
      page: 1,
      page_size: 20,
      order: "desc",
    });

    assert.equal(result.items.length, 2);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.page_size, 20);
    assert.equal(result.pagination.total_items, 2);
    assert.equal(result.pagination.total_pages, 1);
    assert.equal(result.items[0].journal_entry_id, "1");
  });
});

test("service detail: returns header and lines for existing entry", async () => {
  const detailResponses = [
    {
      rows: [
        {
          journal_entry_id: "5",
          transaction_id: "50",
          transaction_type: "DEPOSIT",
          transaction_status: "COMPLETED",
          transaction_amount: "200.00",
          fee_amount: "0.00",
          description: "Deposit",
          entry_date: fixedDate,
          total_debit: "200.00",
          total_credit: "200.00",
          line_count: 2,
        },
      ],
    },
    { rows: [] },
  ];

  await withPoolQuery(detailResponses, async () => {
    const result = await getJournalEntryService("5");

    assert.equal(result.journal_entry.journal_entry_id, "5");
    assert.equal(result.journal_entry.transaction_type, "DEPOSIT");
    assert.equal(result.lines.length, 0);
  });
});

test("service detail: missing entry returns null journal_entry", async () => {
  await withPoolQuery([{ rows: [] }, { rows: [] }], async () => {
    const result = await getJournalEntryService("0");

    assert.equal(result.journal_entry, null);
    assert.equal(result.lines.length, 0);
  });
});

test("controller list: responds 200 with success envelope and pagination", async () => {
  await withPoolQuery(listItemResponses, async () => {
    const { res, statusCode } = mockRes();
    const req = { validated: { query: { transaction_id: null, transaction_type: null, from: null, to: null, page: 1, page_size: 20, order: "desc" } } } as any;

    await listJournalEntriesHandler(req, res);

    assert.equal(statusCode(), 200);
    assert.equal(res.body.status, "success");
    assert.equal(res.body.data.items.length, 2);
    assert.equal(res.body.data.pagination.total_items, 2);
    assert.equal(res.body.data.items[0].transaction_amount, "1000.00");
    assert.equal(typeof res.body.data.items[0].transaction_amount, "string");
    assert.equal(res.body.data.items[0].journal_entry_id, "1");
  });
});

test("controller detail: responds 200 with header and all lines", async () => {
  const detailResponses = [
    {
      rows: [
        {
          journal_entry_id: "7",
          transaction_id: "70",
          transaction_type: "TRANSFER",
          transaction_status: "COMPLETED",
          transaction_amount: "510.00",
          fee_amount: "10.00",
          description: "Transfer",
          entry_date: fixedDate,
          total_debit: "510.00",
          total_credit: "510.00",
          line_count: 3,
        },
      ],
    },
    {
      rows: [
        {
          journal_entry_line_id: "301",
          ledger_account_id: "1",
          account_code: "2000",
          account_name: "Customer Deposits",
          account_category: "LIABILITY",
          bank_account_id: null,
          debit: "510.00",
          credit: "0.00",
        },
      ],
    },
  ];

  await withPoolQuery(detailResponses, async () => {
    const { res, statusCode } = mockRes();
    const req = {
      validated: { params: { journal_entry_id: "7" } },
    } as any;

    await getJournalEntryHandler(req, res);

    assert.equal(statusCode(), 200);
    assert.equal(res.body.status, "success");
    assert.equal(res.body.data.journal_entry.journal_entry_id, "7");
    assert.equal(res.body.data.journal_entry.transaction_type, "TRANSFER");
    assert.equal(res.body.data.lines.length, 1);
    assert.equal(res.body.data.lines[0].journal_entry_line_id, "301");
    assert.equal(res.body.data.lines[0].account_code, "2000");
    assert.equal(res.body.data.lines[0].debit, "510.00");
    assert.equal(typeof res.body.data.lines[0].debit, "string");
  });
});

test("controller detail: missing entry returns 404", async () => {
  await withPoolQuery([{ rows: [] }, { rows: [] }], async () => {
    const { res, statusCode } = mockRes();
    const req = {
      validated: { params: { journal_entry_id: "999999" } },
    } as any;

    await assert.rejects(getJournalEntryHandler(req, res), NotFoundError);
  });
});

const runAuthorize = (role: UserRole | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    const req = { user: role === undefined ? undefined : { role } } as any;
    const res = {} as any;
    authorize(UserRole.ADMIN)(req, res, (err?: unknown) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });

test("authorize: allows ADMIN for journal entries", async () => {
  await runAuthorize(UserRole.ADMIN);
});

test("authorize: forbids CUSTOMER for journal entries", async () => {
  await assert.rejects(runAuthorize(UserRole.CUSTOMER), ForbiddenError);
});

test("authorize: forbids EMPLOYEE for journal entries", async () => {
  await assert.rejects(runAuthorize(UserRole.EMPLOYEE), ForbiddenError);
});

test("authorize: rejects unauthenticated requests for journal entries", async () => {
  await assert.rejects(runAuthorize(undefined), UnauthorizedError);
});
