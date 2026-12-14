import { beforeEach, describe, expect, it, vi } from "vitest"
import { getStatisticsRange } from "@/lib/statistics"
import { statisticsRepository } from "@/server/statistics/statistics.repository"

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }))

vi.mock("@/lib/prisma", () => ({
  prisma: { invoice: { findMany: mocks.findMany, count: mocks.count } },
}))

const range = getStatisticsRange("month", "2026-08-01")

describe("statistics repository discounts", () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([0, 50_000])("loads a %i discount as a number for aggregation", async (discountAmount) => {
    mocks.findMany.mockResolvedValue([{
      status: "CONFIRMED",
      total: { toString: () => "950000" },
      discountAmount: { toString: () => String(discountAmount) },
      createdAt: new Date("2026-08-04T03:00:00.000Z"),
      createdById: "staff-1",
    }])

    const invoices = await statisticsRepository.listConfirmedInvoices(range, { staffId: "staff-1" })

    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { createdById: "staff-1", status: "CONFIRMED", createdAt: { gte: range.start, lt: range.end } },
      select: expect.objectContaining({ total: true, discountAmount: true }),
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
      status: "CANCELLED",
      createdAt: new Date("2026-08-04T03:00:00.000Z"),
      createdBy: { id: "staff-1", name: "Staff One", email: "staff@example.com" },
    }])
    mocks.count.mockResolvedValue(1)

    const result = await statisticsRepository.listInvoices(range, { allStaff: true }, { page: 1, pageSize: 20 })

    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ total: true, discountAmount: true }),
    }))
    expect(result.invoices[0]).toMatchObject({ total: 950_000, discountAmount, status: "CANCELLED" })
    expect(result.total).toBe(1)
  })
})
