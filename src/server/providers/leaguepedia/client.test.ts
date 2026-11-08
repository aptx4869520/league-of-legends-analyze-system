import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LeaguepediaClient, LeaguepediaError } from "./client";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
const rows = (n: number, start = 0) =>
  Array.from({ length: n }, (_, i) => ({ title: { Name: `r${start + i}` } }));

function fakeClient(
  responses: Array<(url: string, init: RequestInit) => Response>,
  extra: ConstructorParameters<typeof LeaguepediaClient>[0] = {},
) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const sleeps: number[] = [];
  const client = new LeaguepediaClient({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      const next = responses.shift();
      if (!next) throw new Error("unexpected request");
      return next(url, init);
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    minIntervalMs: 0,
    ...extra,
  });
  return { client, calls, sleeps };
}

describe("LeaguepediaClient", () => {
  it("pages through results until a short page", async () => {
    const { client, calls } = fakeClient([
      () => json({ cargoquery: rows(500) }),
      () => json({ cargoquery: rows(3, 500) }),
    ]);
    const out = await client.query({ tables: "Tournaments", fields: "Name" });
    expect(out).toHaveLength(503);
    expect(new URL(calls[1].url).searchParams.get("offset")).toBe("500");
    expect(calls[0].init.headers).toMatchObject({
      "User-Agent": expect.stringContaining("lol-as"),
    });
  });

  it("backs off on ratelimited and gives up after the schedule", async () => {
    const limited = () => json({ error: { code: "ratelimited" } });
    const ok = fakeClient([limited, () => json({ cargoquery: rows(1) })], { backoffMs: [5, 10] });
    expect(await ok.client.query({ tables: "T", fields: "F" })).toHaveLength(1);
    expect(ok.sleeps).toEqual([5]);

    const fail = fakeClient([limited, limited, limited], { backoffMs: [5, 10] });
    await expect(fail.client.query({ tables: "T", fields: "F" })).rejects.toThrow(LeaguepediaError);
    expect(fail.sleeps).toEqual([5, 10]);
  });

  it("maps Cargo result keys back to underscored field names", async () => {
    const { client } = fakeClient([
      () =>
        json({ cargoquery: [{ title: { "DateTime UTC": "2026-11-04 06:00:00", BestOf: "5" } }] }),
    ]);
    const [row] = await client.query({ tables: "MatchSchedule", fields: "DateTime_UTC,BestOf" });
    expect(row).toEqual({ DateTime_UTC: "2026-11-04 06:00:00", BestOf: "5" });
  });

  it("serves repeated queries from the cache", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "lp-cache-"));
    const first = fakeClient([() => json({ cargoquery: rows(2) })], { cacheDir });
    await first.client.query({ tables: "T", fields: "F" });
    const second = fakeClient([], { cacheDir });
    expect(await second.client.query({ tables: "T", fields: "F" })).toHaveLength(2);
    expect(second.calls).toHaveLength(0);
  });

  it("logs in with a bot password and sends the session cookie", async () => {
    const { client, calls } = fakeClient(
      [
        () =>
          json(
            { query: { tokens: { logintoken: "tok+\\" } } },
            { headers: { "set-cookie": "session=abc; path=/" } },
          ),
        () => json({ login: { result: "Success" } }),
        () => json({ cargoquery: rows(1) }),
      ],
      { credentials: { username: "me@bot", password: "secret" } },
    );
    await client.query({ tables: "T", fields: "F" });
    expect(calls[1].init.method).toBe("POST");
    expect(String(calls[1].init.body)).toContain("lgname=me%40bot");
    expect((calls[2].init.headers as Record<string, string>).Cookie).toContain("session=abc");
  });

  it("does not leak the password in login errors", async () => {
    const { client } = fakeClient(
      [
        () => json({ query: { tokens: { logintoken: "t" } } }),
        () => json({ login: { result: "Failed" } }),
      ],
      { credentials: { username: "me@bot", password: "secret" } },
    );
    const err = await client.query({ tables: "T", fields: "F" }).catch((e: Error) => e);
    expect(String(err)).not.toContain("secret");
  });
});
