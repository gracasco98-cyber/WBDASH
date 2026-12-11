import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import { setupTestDb, truncateAll, createTestAmazonAccount, type TestDb } from "../helpers/db";
import { runWithAccount } from "../../src/context/account-context";
import { createProduct, createIdentifier } from "../../src/repositories/amazon/product.repo";

// dynamic import after DATABASE_URL is set by setupTestDb — src/db.ts's PrismaClient
// singleton captures env at module load time (same pattern as the other route tests)
let marketingWorkspaceRouter: import("express").Router;

let db: TestDb;
let accountId: string;
let app: express.Express;

beforeAll(async () => {
  db = await setupTestDb();
  process.env.DATABASE_URL = db.databaseUrl;
  ({ marketingWorkspaceRouter } = await import("../../src/amazon/routes/marketing-workspace.routes"));
});
afterAll(async () => { await db.cleanup(); });
beforeEach(async () => {
  await truncateAll(db.prisma);
  accountId = await createTestAmazonAccount(db.prisma);
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => runWithAccount(accountId, () => next()));
  app.use("/", marketingWorkspaceRouter);
});

async function order(id: string, at: string, opts: { asin: string; marketplace?: string; price: number; qty?: number; status?: string; account?: string }) {
  const marketplace = opts.marketplace ?? "IT";
  const amazonAccountId = opts.account ?? accountId;
  const purchaseDate = new Date(at);
  await db.prisma.amazonOrder.create({
    data: {
      amazonAccountId, amazonOrderId: id, purchaseDate, lastUpdatedDate: purchaseDate,
      orderStatus: opts.status ?? "Shipped", marketplace,
    },
  });
  await db.prisma.amazonOrderItem.create({
    data: {
      amazonAccountId, amazonOrderId: id, orderItemId: `${id}-1`, asin: opts.asin, sku: `SKU-${opts.asin}`,
      productTitle: opts.asin, marketplace, quantityOrdered: opts.qty ?? 1, quantityShipped: opts.qty ?? 1,
      itemPrice: opts.price, itemTax: 0, promotionDiscount: 0, purchaseDate,
    } as any,
  });
}

async function seed(): Promise<string> {
  return runWithAccount(accountId, async () => {
    const product = await createProduct(db.prisma, { name: "Resveratrolo" });
    await createIdentifier(db.prisma, { productId: product.id, channelType: "AMAZON", marketplace: "IT", asin: "B0IT", sku: "SKU-B0IT" });
    await createIdentifier(db.prisma, { productId: product.id, channelType: "AMAZON", marketplace: "DE", asin: "B0DE", sku: "SKU-B0DE" });
    await order("O-1", "2026-12-10T08:20:00Z", { asin: "B0IT", price: 20, qty: 2 }); // 09:20 Italy
    await order("O-2", "2026-12-10T08:50:00Z", { asin: "B0IT", price: 10 }); // same Italian hour
    await order("O-3", "2026-12-10T22:30:00Z", { asin: "B0IT", price: 5 }); // 23:30 Italy, still the 10th
    await order("O-4", "2026-12-10T09:10:00Z", { asin: "B0IT", price: 99, status: "Canceled" });
    await order("O-5", "2026-12-10T09:10:00Z", { asin: "B0DE", marketplace: "DE", price: 40 });
    await order("O-6", "2026-12-10T09:10:00Z", { asin: "B0OTHER", price: 77 });
    await order("O-7", "2026-12-11T23:30:00Z", { asin: "B0IT", price: 13 }); // 00:30 Italy on the 12th
    // EU ASINs are often shared: the same ASIN sold on amazon.fr is not an Italian sale.
    await order("O-8", "2026-12-10T08:30:00Z", { asin: "B0IT", marketplace: "FR", price: 50 });
    const otherAccount = await createTestAmazonAccount(db.prisma, { name: "Altro venditore" });
    await order("O-9", "2026-12-10T08:30:00Z", { asin: "B0IT", price: 60, account: otherAccount });
    return product.id;
  });
}

describe("GET /marketing/products/:productId/hourly", () => {
  it("returns the product's Amazon sales per Italian date-hour for one marketplace", async () => {
    const productId = await seed();
    const res = await request(app)
      .get(`/marketing/products/${productId}/hourly`)
      .query({ marketplace: "IT", from: "2026-12-04", to: "2026-12-11" });
    expect(res.status).toBe(200);
    expect(res.body.asins).toEqual(["B0IT"]);
    expect(res.body.points).toEqual([
      { time: "2026-12-10T09:00", revenue: 30, units: 3 },
      { time: "2026-12-10T23:00", revenue: 5, units: 1 },
    ]);
  });

  it("switches to the other marketplace's ASIN", async () => {
    const productId = await seed();
    const res = await request(app)
      .get(`/marketing/products/${productId}/hourly`)
      .query({ marketplace: "de", from: "2026-12-04", to: "2026-12-11" });
    expect(res.status).toBe(200);
    expect(res.body.points).toEqual([{ time: "2026-12-10T10:00", revenue: 40, units: 1 }]);
  });

  it("returns no points when the product has no ASIN in that marketplace", async () => {
    const productId = await seed();
    const res = await request(app)
      .get(`/marketing/products/${productId}/hourly`)
      .query({ marketplace: "FR", from: "2026-12-04", to: "2026-12-11" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ asins: [], points: [] });
  });

  it("rejects malformed or too long ranges", async () => {
    const productId = await seed();
    const bad = await request(app).get(`/marketing/products/${productId}/hourly`).query({ marketplace: "IT", from: "ieri", to: "2026-12-11" });
    const long = await request(app).get(`/marketing/products/${productId}/hourly`).query({ marketplace: "IT", from: "2026-10-01", to: "2026-12-11" });
    expect(bad.status).toBe(400);
    expect(long.status).toBe(400);
  });

  it("answers 404 for an unknown product", async () => {
    const res = await request(app).get("/marketing/products/nope/hourly").query({ marketplace: "IT", from: "2026-12-04", to: "2026-12-11" });
    expect(res.status).toBe(404);
  });
});
