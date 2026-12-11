import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getDateRange, italyDateString, italyDateToUtc, italyDayStart, italyHourKey, italyOffsetHours } from "../../src/amazon/utils/datetime";

describe("getDateRange — Italy timezone boundaries", () => {
  beforeEach(() => {
    // 2026-08-26T12:00:00Z = 14:00 in Italia (CEST, agosto = UTC+2).
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-26T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("'today' starts at Italy midnight (22:00 UTC the previous day in CEST), not server/UTC midnight", () => {
    const { gte, lte } = getDateRange("today");
    expect(gte).toEqual(new Date("2026-08-25T22:00:00.000Z"));
    expect(lte).toEqual(new Date("2026-08-26T21:59:59.999Z"));
  });

  it("LOCK-IN (bug reproduced 2026-08-26 in produzione): un ordine reale piazzato all'1 di notte italiana finisce in 'today', non in 'yesterday'", () => {
    // Ordine Redcare reale: created_date Mirakl 2026-08-25T22:01:39Z, cioè
    // le 00:01 del 26/08 in Italia — l'utente lo cercava sotto "Oggi" e non
    // lo trovava perché il vecchio getDateRange locale di products.routes.ts
    // calcolava "Oggi" nel fuso UTC del server, mettendolo sotto "Ieri".
    const orderTimestamp = new Date("2026-08-25T22:01:39Z");
    const today = getDateRange("today");
    const yesterday = getDateRange("yesterday");

    expect(orderTimestamp >= today.gte! && orderTimestamp <= today.lte!).toBe(true);
    expect(orderTimestamp >= yesterday.gte! && orderTimestamp <= yesterday.lte!).toBe(false);
  });

  it("an order just before the Italy midnight boundary falls in 'yesterday', not 'today'", () => {
    const orderTimestamp = new Date("2026-08-25T21:59:59Z"); // 23:59:59 in Italia il 25/08
    const today = getDateRange("today");
    const yesterday = getDateRange("yesterday");

    expect(orderTimestamp >= today.gte! && orderTimestamp <= today.lte!).toBe(false);
    expect(orderTimestamp >= yesterday.gte! && orderTimestamp <= yesterday.lte!).toBe(true);
  });

  it("'yesterday' is a full 24h Italy day immediately before 'today', with no gap or overlap", () => {
    const today = getDateRange("today");
    const yesterday = getDateRange("yesterday");
    expect(yesterday.lte!.getTime()).toBe(today.gte!.getTime() - 1);
    expect(today.gte!.getTime() - yesterday.gte!.getTime()).toBe(86_400_000);
  });

  it("last14 exists (added alongside products.routes.ts's PeriodTiles 14-day tile) and spans 14 days ending today", () => {
    const { gte, lte } = getDateRange("last14");
    const today = getDateRange("today");
    expect(lte).toEqual(today.lte);
    expect(today.lte!.getTime() - gte!.getTime()).toBeGreaterThan(13 * 86_400_000);
    expect(today.lte!.getTime() - gte!.getTime()).toBeLessThan(15 * 86_400_000);
  });
});

describe("italyDayStart", () => {
  it("returns the same Italy midnight regardless of what time of day the input is", () => {
    const morning = italyDayStart(new Date("2026-08-26T06:00:00Z"));
    const evening = italyDayStart(new Date("2026-08-26T20:00:00Z"));
    expect(morning).toEqual(evening);
    expect(morning).toEqual(new Date("2026-08-25T22:00:00.000Z"));
  });
});

describe("italyDayStart — Italy calendar day, not UTC calendar day", () => {
  afterEach(() => vi.useRealTimers());

  it("between 00:00 and 02:00 Italy returns today's Italy midnight, not yesterday's", () => {
    // 2026-08-25T22:30Z = 00:30 of 26/08 in Italy, while UTC is still on 25/08.
    expect(italyDayStart(new Date("2026-08-25T22:30:00Z"))).toEqual(new Date("2026-08-25T22:00:00.000Z"));
  });

  it("'today' at 00:30 Italy starts at that night's Italy midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-25T22:30:00Z"));
    expect(getDateRange("today").gte).toEqual(new Date("2026-08-25T22:00:00.000Z"));
  });

  it("uses CET (+1) after DST ends on the last Sunday of October", () => {
    // DST ends 2026-10-25: from then on Italy midnight is 23:00 UTC.
    expect(italyDayStart(new Date("2026-10-27T10:00:00Z"))).toEqual(new Date("2026-10-26T23:00:00.000Z"));
    expect(italyDateToUtc("2026-10-27")).toEqual(new Date("2026-10-26T23:00:00.000Z"));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-27T10:00:00Z"));
    expect(italyOffsetHours()).toBe(1);
  });

  it("uses CET (+1) at the midnight of the day DST starts (last Sunday of March)", () => {
    // DST starts 2026-03-29 at 02:00: that day's midnight is still CET.
    expect(italyDayStart(new Date("2026-03-29T12:00:00Z"))).toEqual(new Date("2026-03-28T23:00:00.000Z"));
    expect(italyDayStart(new Date("2026-03-30T12:00:00Z"))).toEqual(new Date("2026-03-29T22:00:00.000Z"));
  });
});

describe("italyDateString", () => {
  it("uses the Italian civil date across the UTC midnight boundary", () => {
    expect(italyDateString(new Date("2026-08-26T21:59:00Z"))).toBe("2026-08-26");
    expect(italyDateString(new Date("2026-08-26T22:01:00Z"))).toBe("2026-08-27");
  });
});

describe("italyHourKey", () => {
  it("labels an instant with its Italian date and hour (CET, winter)", () => {
    expect(italyHourKey(new Date("2026-12-11T13:30:00Z"))).toBe("2026-12-11T14:00");
  });

  it("moves to the next Italian day across UTC 22:00 in summer (CEST)", () => {
    expect(italyHourKey(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01T23:00");
    expect(italyHourKey(new Date("2026-07-01T22:15:00Z"))).toBe("2026-07-02T00:00");
  });

  it("follows the real DST change, not the current offset", () => {
    // 2026-10-25: Italy goes from CEST (+2) to CET (+1) at 01:00 UTC.
    expect(italyHourKey(new Date("2026-10-24T23:30:00Z"))).toBe("2026-10-25T01:00");
    expect(italyHourKey(new Date("2026-10-25T02:30:00Z"))).toBe("2026-10-25T03:00");
  });
});
