import { expect, test } from "@playwright/test"

const staff = { id: "staff-1", email: "staff@example.com", name: "Nhân viên A", isActive: true }
const statistics = {
  viewerRole: "ADMIN",
  selectedStaffId: null,
  period: { type: "month", date: "2026-08-01", label: "Tháng 08/2026", start: "2026-07-31T17:00:00.000Z", end: "2026-08-31T17:00:00.000Z" },
  summary: { revenue: 600_000, commission: -10_000, invoiceCount: 2 },
  buckets: [
    { key: "2026-08-01", label: "01/08", revenue: 500_000, discountAmount: 70_000, commission: -20_000, invoiceCount: 1 },
    { key: "2026-08-02", label: "02/08", revenue: 100_000, discountAmount: 0, commission: 10_000, invoiceCount: 1 },
  ],
  staff: [staff],
  staffSummary: [{ ...staff, revenue: 600_000, commission: -10_000, invoiceCount: 2 }],
  invoices: [
    { id: "invoice-1", invoiceNumber: "HD-1", customerName: "Khách hàng A", phone: "0900000000", total: 500_000, discountAmount: 70_000, status: "CONFIRMED", createdAt: "2026-08-01T03:00:00.000Z", createdBy: staff },
    { id: "invoice-2", invoiceNumber: "HD-2", customerName: "Khách hàng B", phone: "0900000001", total: 100_000, discountAmount: 0, status: "CONFIRMED", createdAt: "2026-08-02T03:00:00.000Z", createdBy: staff },
    { id: "invoice-3", invoiceNumber: "HD-3", customerName: "Khách hàng C", phone: "0900000002", total: 950_000, discountAmount: 50_000, status: "CANCELLED", createdAt: "2026-08-03T03:00:00.000Z", createdBy: staff },
  ],
  pagination: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test.describe(`statistics at ${viewport.width}px`, () => {
    test.use({ viewport })

    test("shows invoice discounts and negative commissions without page overflow", async ({ page }) => {
      await page.route("**/api/auth/me", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { user: { role: "ADMIN" } } }) })
      })
      await page.route("**/api/statistics?**", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: statistics }) })
      })

      await page.goto("/statistics")

      await expect(page.getByRole("columnheader", { name: "Giảm giá", exact: true })).toHaveCount(2)
      const timeTable = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Mốc", exact: true }) })
      await expect(timeTable.getByRole("columnheader")).toHaveText(["Mốc", "Doanh thu", "Giảm giá", "Hoa hồng"])
      await expect(timeTable.getByRole("row").filter({ hasText: "01/08" }).getByRole("cell").nth(2)).toHaveText("70.000đ")
      await expect(timeTable.getByRole("row").filter({ hasText: "02/08" }).getByRole("cell").nth(2)).toHaveText("0đ")
      for (const [invoiceNumber, discount] of [["HD-1", "70.000đ"], ["HD-2", "0đ"], ["HD-3", "50.000đ"]]) {
        const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: invoiceNumber, exact: true }) })
        await expect(row.getByRole("cell").nth(4)).toHaveText(discount)
      }
      await expect(page.getByLabel("Tổng quan").getByText("-10.000đ", { exact: true })).toBeVisible()

      const chart = page.getByRole("img", { name: "Biểu đồ doanh thu và hoa hồng" })
      await expect(chart.locator("rect").filter({ hasText: "Hoa hồng: -20.000đ" })).toBeVisible()
      const bars = await chart.evaluate((svg) => {
        const baseline = Number(svg.querySelector('line[data-axis="zero"]')?.getAttribute("y1"))
        return Array.from(svg.querySelectorAll("rect")).map((bar) => ({
          baseline,
          title: bar.textContent,
          y: Number(bar.getAttribute("y")),
          height: Number(bar.getAttribute("height")),
        }))
      })
      const negativeBar = bars.find((bar) => bar.title?.includes("Hoa hồng: -20.000đ"))!
      expect(negativeBar.y).toBe(negativeBar.baseline)
      expect(negativeBar.height).toBeGreaterThan(0)
      expect(bars.every((bar) => Number.isFinite(bar.height) && bar.height >= 0)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    })
  })
}
