import { describe, expect, it } from "vitest"
import { aggregateStatistics, calculateCommission, calculateStatisticsDiscount, getStatisticsRange, todayInVietnam } from "@/lib/statistics"
import { calculateInvoiceTotals } from "@/lib/money"

describe("statistics discount exclusions", () => {
  it.each([
    "Bỗng nấu ăn 9Chum",
    "BỖNG NẤU ĂN 9CHUM – 5 lít",
    "bong nau an",
    "Mộc Quế Hương",
    "Rượu Mộc Quế Hương 9Chum – 1 lít",
    "MOC QUE HUONG",
    "Mộc Quế Hương".normalize("NFD"),
  ])("excludes the discount for %s", (productName) => {
    expect(calculateStatisticsDiscount(40_000, [{ productName, lineTotal: 400_000 }])).toBe(0)
  })

  it("keeps discounts for other products, including other Mộc and cinnamon products", () => {
    expect(calculateStatisticsDiscount(40_000, [
      { productName: "Mộc Lâm Tửu", lineTotal: 100_000 },
      { productName: "Rượu quế", lineTotal: 100_000 },
      { productName: "Rượu mơ 9Chum", lineTotal: 200_000 },
    ])).toBe(40_000)
  })

  it.each([
    { discountType: "PERCENTAGE" as const, discountValue: 10 },
    { discountType: "AMOUNT" as const, discountValue: 40_000 },
  ])("allocates a $discountType discount by merchandise value without including shipping", ({ discountType, discountValue }) => {
    const totals = calculateInvoiceTotals([{ unitPrice: 300_000, quantity: 1 }, { unitPrice: 50_000, quantity: 2 }], 50_000, "DELIVERY_APP", discountType, discountValue)

    expect(calculateStatisticsDiscount(totals.discountAmount, [
      { productName: "Rượu mơ 9Chum", lineTotal: totals.lineTotals[0] },
      { productName: "Bỗng nấu ăn 9Chum", lineTotal: totals.lineTotals[1] },
    ])).toBe(30_000)
    expect(totals.discountAmount).toBe(40_000)
    expect(totals.total).toBe(410_000)
  })

  it("excludes both product groups in a mixed invoice", () => {
    expect(calculateStatisticsDiscount(50_000, [
      { productName: "Rượu mơ", lineTotal: 300_000 },
      { productName: "Bỗng nấu ăn", lineTotal: 100_000 },
      { productName: "Mộc Quế Hương", lineTotal: 100_000 },
    ])).toBe(30_000)
  })

  it.each([
    { discountAmount: 1, eligible: 1, excluded: 1, expected: 1 },
    { discountAmount: 1, eligible: 1, excluded: 2, expected: 0 },
    { discountAmount: 0, eligible: 100, excluded: 100, expected: 0 },
    { discountAmount: 0, eligible: 0, excluded: 0, expected: 0 },
    { discountAmount: 99_999_999_999_998, eligible: 50_000_000_000_000, excluded: 49_999_999_999_999, expected: 49_999_999_999_999 },
  ])("rounds the eligible share of $discountAmount to $expected đồng", ({ discountAmount, eligible, excluded, expected }) => {
    expect(calculateStatisticsDiscount(discountAmount, [
      { productName: "Rượu mơ", lineTotal: eligible },
      { productName: "Bỗng nấu ăn", lineTotal: excluded },
    ])).toBe(expected)
  })
})

describe("statistics periods", () => {
  it("uses the calendar date in Vietnam", () => {
    expect(todayInVietnam(new Date("2026-08-20T16:59:59.000Z"))).toBe("2026-08-20")
    expect(todayInVietnam(new Date("2026-08-20T17:00:00.000Z"))).toBe("2026-08-21")
  })

  it("builds a Vietnam day with 24 hourly buckets", () => {
    const range = getStatisticsRange("day", "2026-08-21")

    expect(range.start.toISOString()).toBe("2026-08-20T17:00:00.000Z")
    expect(range.end.toISOString()).toBe("2026-08-21T17:00:00.000Z")
    expect(range.buckets).toHaveLength(24)
    expect(range.buckets[0]).toMatchObject({ key: "2026-08-21-00", label: "00h" })
    expect(range.buckets[23]).toMatchObject({ key: "2026-08-21-23", label: "23h" })
  })

  it("starts weeks on Monday across a year boundary", () => {
    const range = getStatisticsRange("week", "2025-01-01")

    expect(range.start.toISOString()).toBe("2024-12-29T17:00:00.000Z")
    expect(range.end.toISOString()).toBe("2025-01-05T17:00:00.000Z")
    expect(range.buckets.map((bucket) => bucket.key)).toEqual([
      "2024-12-30", "2024-12-31", "2025-01-01", "2025-01-02", "2025-01-03", "2025-01-04", "2025-01-05",
    ])
  })

  it("includes leap day in a monthly period", () => {
    const range = getStatisticsRange("month", "2024-02-12")

    expect(range.buckets).toHaveLength(29)
    expect(range.buckets.at(-1)?.key).toBe("2024-02-29")
    expect(range.end.toISOString()).toBe("2024-02-29T17:00:00.000Z")
  })

  it("uses the selected month to resolve quarters and years", () => {
    const quarter = getStatisticsRange("quarter", "2026-05-01")
    const year = getStatisticsRange("year", "2026-09-01")

    expect(quarter.buckets.map((bucket) => bucket.key)).toEqual(["2026-04", "2026-05", "2026-06"])
    expect(quarter.start.toISOString()).toBe("2026-03-31T17:00:00.000Z")
    expect(quarter.end.toISOString()).toBe("2026-06-30T17:00:00.000Z")
    expect(year.buckets).toHaveLength(12)
    expect(year.buckets[0]?.key).toBe("2026-01")
    expect(year.buckets.at(-1)?.key).toBe("2026-12")
  })
})

describe("statistics aggregation", () => {
  it.each([
    { label: "no discount", total: 1_000_000, discountAmount: 0, expected: 100_000 },
    { label: "a fixed discount", total: 950_000, discountAmount: 50_000, expected: 45_000 },
    { label: "a percentage discount converted to money", total: 900_000, discountAmount: 100_000, expected: -10_000 },
    { label: "zero commission", total: 1_000_000, discountAmount: 100_000, expected: 0 },
    { label: "negative commission", total: 500_000, discountAmount: 70_000, expected: -20_000 },
    { label: "rounding before subtracting the discount", total: 15, discountAmount: 1, expected: 1 },
  ])("calculates commission with $label", ({ total, discountAmount, expected }) => {
    expect(calculateCommission(total, discountAmount)).toBe(expected)
  })

  it("groups confirmed invoices and rounds commission per invoice", () => {
    const range = getStatisticsRange("day", "2026-08-21")
    const result = aggregateStatistics([
      { status: "CONFIRMED", total: 15, discountAmount: 0, createdAt: new Date("2026-08-20T17:05:00.000Z") },
      { status: "CONFIRMED", total: 15, discountAmount: 0, createdAt: new Date("2026-08-20T17:55:00.000Z") },
      { status: "CONFIRMED", total: 100, discountAmount: 0, createdAt: new Date("2026-08-20T18:05:00.000Z") },
      { status: "CANCELLED", total: 1_000, discountAmount: 0, createdAt: new Date("2026-08-20T18:15:00.000Z") },
    ], range)

    expect(result.summary).toEqual({ revenue: 130, commission: 14, invoiceCount: 3 })
    expect(result.buckets[0]).toMatchObject({ revenue: 30, discountAmount: 0, commission: 4, invoiceCount: 2 })
    expect(result.buckets[1]).toMatchObject({ revenue: 100, discountAmount: 0, commission: 10, invoiceCount: 1 })
    expect(result.buckets.slice(2).every((bucket) => bucket.revenue === 0 && bucket.discountAmount === 0 && bucket.commission === 0 && bucket.invoiceCount === 0)).toBe(true)
  })

  it("subtracts each confirmed invoice discount without changing revenue or counting cancelled and out-of-range invoices", () => {
    const result = aggregateStatistics([
      { status: "CONFIRMED", total: 15, discountAmount: 1, createdAt: new Date("2026-08-20T17:05:00.000Z") },
      { status: "CONFIRMED", total: 15, discountAmount: 1, createdAt: new Date("2026-08-20T17:55:00.000Z") },
      { status: "CONFIRMED", total: 500_000, discountAmount: 70_000, createdAt: new Date("2026-08-20T18:05:00.000Z") },
      { status: "CANCELLED", total: 1_000, discountAmount: 500, createdAt: new Date("2026-08-20T18:15:00.000Z") },
      { status: "CONFIRMED", total: 1_000, discountAmount: 500, createdAt: new Date("2026-08-21T17:00:00.000Z") },
    ], getStatisticsRange("day", "2026-08-21"))

    expect(result.summary).toEqual({ revenue: 500_030, commission: -19_998, invoiceCount: 3 })
    expect(result.buckets[0]).toMatchObject({ revenue: 30, discountAmount: 2, commission: 2, invoiceCount: 2 })
    expect(result.buckets[1]).toMatchObject({ revenue: 500_000, discountAmount: 70_000, commission: -20_000, invoiceCount: 1 })
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.discountAmount, 0)).toBe(70_002)
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.commission, 0)).toBe(result.summary.commission)
  })

  it("groups month, quarter and year data into the requested bucket units", () => {
    const month = aggregateStatistics([
      { status: "CONFIRMED", total: 100, discountAmount: 1, createdAt: new Date("2024-02-28T17:00:00.000Z") },
    ], getStatisticsRange("month", "2024-02-01"))
    const quarter = aggregateStatistics([
      { status: "CONFIRMED", total: 200, discountAmount: 2, createdAt: new Date("2026-04-30T17:00:00.000Z") },
    ], getStatisticsRange("quarter", "2026-05-01"))
    const year = aggregateStatistics([
      { status: "CONFIRMED", total: 300, discountAmount: 3, createdAt: new Date("2026-11-30T17:00:00.000Z") },
    ], getStatisticsRange("year", "2026-01-01"))

    expect(month.buckets[28]).toMatchObject({ key: "2024-02-29", revenue: 100, discountAmount: 1 })
    expect(quarter.buckets[1]).toMatchObject({ key: "2026-05", revenue: 200, discountAmount: 2 })
    expect(year.buckets[11]).toMatchObject({ key: "2026-12", revenue: 300, discountAmount: 3 })
  })
})
