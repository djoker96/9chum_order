import { describe, expect, it, vi } from "vitest"
import { getStatistics, type StatisticsRepository } from "@/server/statistics/statistics.service"

const staffUser = { id: "staff-1", email: "staff@example.com", name: "Staff One", role: "STAFF" as const }
const adminUser = { id: "admin-1", email: "admin@example.com", name: "Admin", role: "ADMIN" as const }
const staffAccounts = [
  { id: "staff-1", email: "staff@example.com", name: "Staff One", isActive: true },
  { id: "staff-2", email: "old@example.com", name: "Former Staff", isActive: false },
]

function makeRepository(overrides: Partial<StatisticsRepository> = {}): StatisticsRepository {
  return {
    listStaff: vi.fn(async () => staffAccounts),
    listConfirmedInvoices: vi.fn(async () => []),
    listInvoices: vi.fn(async () => ({ invoices: [], total: 0 })),
    ...overrides,
  }
}

const query = { period: "month" as const, date: "2026-08-01", page: 1, pageSize: 20 }

describe("statistics service", () => {
  it("always limits staff to invoices they created", async () => {
    const repository = makeRepository()

    const result = await getStatistics({ ...query, staffId: "staff-2" }, staffUser, repository)

    expect(repository.listStaff).not.toHaveBeenCalled()
    expect(repository.listConfirmedInvoices).toHaveBeenCalledWith(expect.any(Object), { staffId: "staff-1" })
    expect(repository.listInvoices).toHaveBeenCalledWith(expect.any(Object), { staffId: "staff-1" }, { page: 1, pageSize: 20, search: undefined })
    expect(result.selectedStaffId).toBe("staff-1")
  })

  it("limits the admin all view to staff and summarizes every staff account", async () => {
    const repository = makeRepository({
      listConfirmedInvoices: vi.fn(async () => [{
        status: "CONFIRMED" as const,
        total: 105,
        discountAmount: 0,
        createdAt: new Date("2026-08-04T03:00:00.000Z"),
        createdById: "staff-2",
      }]),
    })

    const result = await getStatistics(query, adminUser, repository)

    expect(repository.listConfirmedInvoices).toHaveBeenCalledWith(expect.any(Object), { allStaff: true })
    expect(repository.listInvoices).toHaveBeenCalledWith(expect.any(Object), { allStaff: true }, expect.any(Object))
    expect(result.summary).toEqual({ revenue: 105, commission: 11, invoiceCount: 1 })
    expect(result.staffSummary).toEqual([
      { id: "staff-1", email: "staff@example.com", name: "Staff One", isActive: true, revenue: 0, commission: 0, invoiceCount: 0 },
      { id: "staff-2", email: "old@example.com", name: "Former Staff", isActive: false, revenue: 105, commission: 11, invoiceCount: 1 },
    ])
  })

  it("keeps overall, time bucket, and staff commissions consistent after discounts, including negative amounts", async () => {
    const repository = makeRepository({
      listConfirmedInvoices: vi.fn(async () => [
        { status: "CONFIRMED" as const, total: 500_000, discountAmount: 70_000, createdAt: new Date("2026-08-04T03:00:00.000Z"), createdById: "staff-1" },
        { status: "CONFIRMED" as const, total: 950_000, discountAmount: 50_000, createdAt: new Date("2026-08-05T03:00:00.000Z"), createdById: "staff-2" },
      ]),
    })

    const result = await getStatistics(query, adminUser, repository)

    expect(result.summary).toEqual({ revenue: 1_450_000, commission: 25_000, invoiceCount: 2 })
    expect(result.staffSummary[0]).toMatchObject({ id: "staff-1", revenue: 500_000, commission: -20_000, invoiceCount: 1 })
    expect(result.staffSummary[1]).toMatchObject({ id: "staff-2", revenue: 950_000, commission: 45_000, invoiceCount: 1 })
    expect(result.buckets[3]).toMatchObject({ discountAmount: 70_000, commission: -20_000 })
    expect(result.buckets[4]).toMatchObject({ discountAmount: 50_000, commission: 45_000 })
    expect(result.staffSummary.reduce((sum, staff) => sum + staff.commission, 0)).toBe(result.summary.commission)
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.commission, 0)).toBe(result.summary.commission)
  })

  it("allows an admin to select an inactive staff account", async () => {
    const repository = makeRepository()

    const result = await getStatistics({ ...query, staffId: "staff-2" }, adminUser, repository)

    expect(repository.listConfirmedInvoices).toHaveBeenCalledWith(expect.any(Object), { staffId: "staff-2" })
    expect(result.selectedStaffId).toBe("staff-2")
    expect(result.staffSummary).toEqual([])
  })

  it("rejects an invalid staff id before querying invoices", async () => {
    const repository = makeRepository()

    await expect(getStatistics({ ...query, staffId: "missing" }, adminUser, repository)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_STAFF",
    })
    expect(repository.listConfirmedInvoices).not.toHaveBeenCalled()
    expect(repository.listInvoices).not.toHaveBeenCalled()
  })

  it("returns cancelled invoices in the list without counting them", async () => {
    const repository = makeRepository({
      listConfirmedInvoices: vi.fn(async () => []),
      listInvoices: vi.fn(async () => ({
        invoices: [{
          id: "invoice-1",
          invoiceNumber: "HD-1",
          customerName: "Khách hàng",
          phone: "0900000000",
          total: 1_000,
          discountAmount: 500,
          status: "CANCELLED" as const,
          createdAt: new Date("2026-08-04T03:00:00.000Z"),
          createdBy: { id: "staff-1", name: "Staff One", email: "staff@example.com" },
        }],
        total: 1,
      })),
    })

    const result = await getStatistics(query, adminUser, repository)

    expect(result.summary).toEqual({ revenue: 0, commission: 0, invoiceCount: 0 })
    expect(result.invoices).toHaveLength(1)
    expect(result.invoices[0]?.status).toBe("CANCELLED")
    expect(result.invoices[0]?.discountAmount).toBe(500)
  })
})
