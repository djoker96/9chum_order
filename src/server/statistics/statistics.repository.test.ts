import { beforeEach, describe, expect, it, vi } from "vitest"
import { getStatisticsRange } from "@/lib/statistics"
import { statisticsRepository } from "@/server/statistics/statistics.repository"
import { getStatistics } from "@/server/statistics/statistics.service"

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn(), listStaff: vi.fn() }))

vi.mock("@/lib/prisma", () => ({
  prisma: { invoice: { findMany: mocks.findMany, count: mocks.count }, user: { findMany: mocks.listStaff } },
}))

const range = getStatisticsRange("month", "2026-08-01")

describe("statistics repository discounts", () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([0, 50_000])("loads a %i discount as a number for aggregation", async (discountAmount) => {
    mocks.findMany.mockResolvedValue([{
      status: "CONFIRMED",
      total: { toString: () => "950000" },
      discountAmount: { toString: () => String(discountAmount) },
      items: [{ productName: "Rượu mơ", lineTotal: { toString: () => "1000000" } }],
      createdAt: new Date("2026-08-04T03:00:00.000Z"),
      createdById: "staff-1",
    }])

    const invoices = await statisticsRepository.listConfirmedInvoices(range, { staffId: "staff-1" })

    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { createdById: "staff-1", status: "CONFIRMED", createdAt: { gte: range.start, lt: range.end } },
      select: expect.objectContaining({ total: true, discountAmount: true, items: { select: { productName: true, lineTotal: true } } }),
    }))
    expect(invoices[0]).toMatchObject({ total: 950_000, discountAmount })
  })

  it.each([0, 50_000])("returns a %i discount as a number in the invoice list", async (discountAmount) => {
    mocks.findMany.mockResolvedValue([{
      id: "invoice-1",
      invoiceNumber: "HD-1",
      customerName: "Khách hàng",
      phone: "0900000000",
      total: { toString: () => "950000" },
      discountAmount: { toString: () => String(discountAmount) },
      items: [{ productName: "Rượu mơ", lineTotal: { toString: () => "1000000" } }],
      status: "CANCELLED",
      createdAt: new Date("2026-08-04T03:00:00.000Z"),
      createdBy: { id: "staff-1", name: "Staff One", email: "staff@example.com" },
    }])
    mocks.count.mockResolvedValue(1)

    const result = await statisticsRepository.listInvoices(range, { allStaff: true }, { page: 1, pageSize: 20 })

    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ total: true, discountAmount: true, items: { select: { productName: true, lineTotal: true } } }),
    }))
    expect(result.invoices[0]).toMatchObject({ total: 950_000, discountAmount, status: "CANCELLED" })
    expect(result.total).toBe(1)
  })

  it.each([
    { label: "only cooking products", items: [{ productName: "Bỗng nấu ăn 9Chum", lineTotal: 400_000 }], expected: 0 },
    { label: "only Mộc Quế Hương", items: [{ productName: "Mộc Quế Hương 9Chum", lineTotal: 400_000 }], expected: 0 },
    { label: "mixed products", items: [{ productName: "Rượu mơ", lineTotal: 300_000 }, { productName: "Bỗng nấu ăn", lineTotal: 50_000 }, { productName: "Mộc Quế Hương", lineTotal: 50_000 }], expected: 30_000 },
    { label: "other products", items: [{ productName: "Mộc Lâm Tửu", lineTotal: 400_000 }], expected: 40_000 },
  ])("uses the same eligible discount for aggregation and the list with $label", async ({ items, expected }) => {
    const rawInvoice = {
      id: "invoice-1", invoiceNumber: "HD-1", customerName: "Khách hàng", phone: "0900000000",
      total: 360_000, discountAmount: 40_000, items, status: "CONFIRMED",
      createdAt: new Date("2026-08-04T03:00:00.000Z"), createdById: "staff-1",
      createdBy: { id: "staff-1", name: "Staff One", email: "staff@example.com" },
    }
    mocks.findMany.mockResolvedValue([rawInvoice])
    mocks.count.mockResolvedValue(1)

    const confirmed = await statisticsRepository.listConfirmedInvoices(range, { staffId: "staff-1" })
    const list = await statisticsRepository.listInvoices(range, { staffId: "staff-1" }, { page: 1, pageSize: 20 })

    expect(confirmed[0].discountAmount).toBe(expected)
    expect(list.invoices[0].discountAmount).toBe(expected)
    expect(list.invoices[0]).not.toHaveProperty("items")
    expect(rawInvoice.discountAmount).toBe(40_000)
  })

  it("applies the eligible discount consistently to invoice rows, time buckets, overall commission and staff commission", async () => {
    const staff = { id: "staff-1", email: "staff@example.com", name: "Staff One", isActive: true }
    mocks.listStaff.mockResolvedValue([staff])
    mocks.findMany.mockResolvedValue([{
      id: "invoice-1", invoiceNumber: "HD-1", customerName: "Khách hàng", phone: "0900000000",
      total: 360_000, discountAmount: 40_000, status: "CONFIRMED",
      items: [{ productName: "Rượu mơ", lineTotal: 300_000 }, { productName: "Bỗng nấu ăn", lineTotal: 100_000 }],
      createdAt: new Date("2026-08-04T03:00:00.000Z"), createdById: staff.id, createdBy: staff,
    }])
    mocks.count.mockResolvedValue(1)

    const result = await getStatistics(
      { period: "month", date: "2026-08-01", page: 1, pageSize: 20 },
      { id: "admin-1", email: "admin@example.com", name: "Admin", role: "ADMIN" },
    )

    expect(result.invoices[0]).toMatchObject({ total: 360_000, discountAmount: 30_000 })
    expect(result.buckets[3]).toMatchObject({ revenue: 360_000, discountAmount: 30_000, commission: 6_000 })
    expect(result.summary).toEqual({ revenue: 360_000, commission: 6_000, invoiceCount: 1 })
    expect(result.staffSummary[0]).toMatchObject({ revenue: 360_000, commission: 6_000, invoiceCount: 1 })
  })
})
