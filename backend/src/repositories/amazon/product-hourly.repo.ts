import { Prisma, type PrismaClient } from "@prisma/client";
import { getCurrentAccountIds } from "../../context/account-context";

export interface ProductHourlyPoint {
  time: string; // "YYYY-MM-DDTHH:00", Italian civil time
  revenue: number; // sum of itemPrice: VAT included, like the dashboard tiles
  units: number;
}

/**
 * Amazon sales of some ASINs in one marketplace, per Italian date-hour.
 * Same rules as the dashboard product tiles (product-performance.repo):
 * cancelled orders excluded, revenue = itemPrice (Amazon prices include VAT).
 * Hour keys match the Amazon and Shopify hourly timeseries.
 */
export async function findProductHourlySales(
  prisma: PrismaClient,
  params: { asins: string[]; marketplace: string; from: Date; to: Date },
): Promise<ProductHourlyPoint[]> {
  if (params.asins.length === 0) return [];
  // purchaseDate is a UTC "timestamp without time zone": compare against UTC wall time.
  const rows = await prisma.$queryRaw<Array<{ time: string; revenue: number; units: number }>>`
    SELECT
      TO_CHAR(i."purchaseDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Rome', 'YYYY-MM-DD"T"HH24:00') AS time,
      COALESCE(SUM(i."itemPrice"), 0)::FLOAT8 AS revenue,
      COALESCE(SUM(i."quantityOrdered"), 0)::INTEGER AS units
    FROM "AmazonOrderItem" i
    JOIN "AmazonOrder" o
      ON o."amazonAccountId" = i."amazonAccountId" AND o."amazonOrderId" = i."amazonOrderId"
    WHERE i."amazonAccountId" IN (${Prisma.join(getCurrentAccountIds())})
      AND i."asin" IN (${Prisma.join(params.asins)})
      AND i."marketplace" = ${params.marketplace}
      AND i."purchaseDate" >= ${params.from.toISOString()}::timestamp
      AND i."purchaseDate" <= ${params.to.toISOString()}::timestamp
      AND o."orderStatus" NOT IN ('Canceled', 'Cancelled')
    GROUP BY 1
    ORDER BY 1
  `;
  return rows.map((row) => ({ time: row.time, revenue: Number(row.revenue), units: Number(row.units) }));
}
