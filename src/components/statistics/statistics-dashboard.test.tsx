import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StatisticsDashboard } from "@/components/statistics/statistics-dashboard"

const buckets = [
  { key: "2026-08-01", label: "01/08", revenue: 1_000_000, discountAmount: 0, commission: 100_000, invoiceCount: 1 },
  { key: "2026-08-02", label: "02/08", revenue: 0, discountAmount: 0, commission: 0, invoiceCount: 0 },
]

const statisticsResponse = {
  success: true,
  data: {
    viewerRole: "ADMIN",
    selectedStaffId: null,
    period: { type: "month", date: "2026-08-01", label: "Tháng 08/2026", start: "2026-07-31T17:00:00.000Z", end: "2026-08-31T17:00:00.000Z" },
    summary: { revenue: 1_000_000, commission: 100_000, invoiceCount: 1 },
    buckets,
    staff: [
      { id: "staff-1", email: "staff@example.com", name: "Nhân viên A", isActive: true },
      { id: "staff-2", email: "old@example.com", name: "Nhân viên cũ", isActive: false },
    ],
    staffSummary: [
      { id: "staff-1", email: "staff@example.com", name: "Nhân viên A", isActive: true, revenue: 1_000_000, commission: 100_000, invoiceCount: 1 },
      { id: "staff-2", email: "old@example.com", name: "Nhân viên cũ", isActive: false, revenue: 0, commission: 0, invoiceCount: 0 },
    ],
    invoices: [{
      id: "invoice-1",
      invoiceNumber: "HD-1",
      customerName: "Khách hàng A",
      phone: "0900000000",
      total: 1_000_000,
      discountAmount: 0,
      status: "CONFIRMED",
      createdAt: "2026-08-01T03:00:00.000Z",
      createdBy: { id: "staff-1", name: "Nhân viên A", email: "staff@example.com" },
    }],
    pagination: { page: 1, pageSize: 20, total: 21, totalPages: 2 },
  },
}

function response(payload: unknown, ok = true): Response {
  return { ok, json: async () => payload } as Response
}

async function flushLoad(): Promise<void> {
  await act(async () => { await vi.runOnlyPendingTimersAsync() })
}

describe("StatisticsDashboard", () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-08-20T17:30:00.000Z"))
    vi.stubGlobal("fetch", fetchMock)
    fetchMock.mockResolvedValue(response(statisticsResponse))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("defaults to the current month in Vietnam and renders the report", async () => {
    const { container } = render(<StatisticsDashboard />)
    await flushLoad()

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("period=month&date=2026-08-01"), expect.objectContaining({ cache: "no-store" }))
    expect(screen.getByLabelText("Thời gian")).toHaveAttribute("type", "month")
    expect(screen.getByLabelText("Thời gian")).toHaveValue("2026-08")
    expect(screen.getByRole("group", { name: "Chu kỳ" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Thống kê doanh thu" })).toBeInTheDocument()
    expect(screen.getByText("Tháng 08/2026")).toBeInTheDocument()
    expect(screen.getByText("HD-1")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Biểu đồ doanh thu và hoa hồng" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Số lượng hóa đơn" })).not.toBeInTheDocument()
    expect(container.querySelector("title")).toHaveTextContent("01/08 – Doanh thu: 1.000.000đ")
    expect(Array.from(container.querySelectorAll('text[data-axis="y"]')).some((node) => node.textContent === "1.000.000đ")).toBe(true)
  })

  it("shows total discounts between revenue and commission for each time bucket, including zero", async () => {
    fetchMock.mockResolvedValue(response({
      ...statisticsResponse,
      data: { ...statisticsResponse.data, buckets: [{ ...buckets[0], discountAmount: 70_000, commission: 30_000 }, buckets[1]] },
    }))

    render(<StatisticsDashboard />)
    await flushLoad()

    const table = screen.getByRole("columnheader", { name: /^Mốc$/ }).closest("table")!
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Mốc", "Doanh thu", "Giảm giá", "Hoa hồng"])
    const rows = within(table).getAllByRole("row")
    expect(within(rows[1]).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["01/08", "1.000.000đ", "70.000đ", "30.000đ"])
    expect(within(rows[2]).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["02/08", "0đ", "0đ", "0đ"])
  })

  it.each([
    { discountAmount: 0, expected: "0đ", status: "CONFIRMED" },
    { discountAmount: 50_000, expected: "50.000đ", status: "CANCELLED" },
  ])("shows $expected in the discount column for a $status invoice", async ({ discountAmount, expected, status }) => {
    fetchMock.mockResolvedValue(response({
      ...statisticsResponse,
      data: { ...statisticsResponse.data, invoices: statisticsResponse.data.invoices.map((invoice) => ({ ...invoice, discountAmount, status })) },
    }))

    render(<StatisticsDashboard />)
    await flushLoad()

    const row = screen.getByRole("link", { name: "HD-1" }).closest("tr")!
    const table = row.closest("table")!
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Mã hóa đơn", "Khách hàng", "Người tạo", "Tổng tiền", "Giảm giá", "Trạng thái", "Ngày tạo",
    ])
    expect(within(row).getAllByRole("cell")[4]).toHaveTextContent(expected)
  })

  it("renders negative commission below zero with valid SVG bars and negative currency labels", async () => {
    fetchMock.mockResolvedValue(response({
      ...statisticsResponse,
      data: {
        ...statisticsResponse.data,
        summary: { revenue: 500_000, commission: -20_000, invoiceCount: 1 },
        buckets: [{ ...buckets[0], revenue: 500_000, commission: -20_000 }],
        staffSummary: [{ ...statisticsResponse.data.staffSummary[0], revenue: 500_000, commission: -20_000 }],
      },
    }))

    const { container } = render(<StatisticsDashboard />)
    await flushLoad()

    expect(screen.getAllByText("-20.000đ")).toHaveLength(4)
    const zeroLine = container.querySelector('line[data-axis="zero"]')!
    const baseline = Number(zeroLine.getAttribute("y1"))
    const negativeBar = Array.from(container.querySelectorAll("rect")).find((bar) => bar.textContent?.includes("Hoa hồng: -20.000đ"))!
    expect(baseline).toBeGreaterThan(16)
    expect(baseline).toBeLessThan(206)
    expect(Number(negativeBar.getAttribute("y"))).toBe(baseline)
    expect(Number(negativeBar.getAttribute("height"))).toBeGreaterThan(0)
    for (const bar of container.querySelectorAll("rect")) {
      const y = Number(bar.getAttribute("y"))
      const height = Number(bar.getAttribute("height"))
      expect(Number.isFinite(y) && Number.isFinite(height)).toBe(true)
      expect(height).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(16)
      expect(y + height).toBeLessThanOrEqual(206)
    }
    expect(Array.from(container.querySelectorAll('text[data-axis="y"]')).some((node) => node.textContent === "-20.000đ")).toBe(true)
  })

  it("switches periods and uses native date or month inputs", async () => {
    render(<StatisticsDashboard />)
    await flushLoad()

    fireEvent.click(screen.getByRole("button", { name: "Tuần" }))
    await flushLoad()
    expect(screen.getByLabelText("Thời gian")).toHaveAttribute("type", "date")
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("period=week&date=2026-08-21"), expect.objectContaining({ cache: "no-store" }))
    fireEvent.change(screen.getByLabelText("Thời gian"), { target: { value: "2026-08-15" } })
    await flushLoad()
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("period=week&date=2026-08-15"), expect.objectContaining({ cache: "no-store" }))

    fireEvent.click(screen.getByRole("button", { name: "Quý" }))
    await flushLoad()
    expect(screen.getByLabelText("Thời gian")).toHaveAttribute("type", "month")
    fireEvent.change(screen.getByLabelText("Thời gian"), { target: { value: "2026-05" } })
    await flushLoad()
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("period=quarter&date=2026-05-01"), expect.objectContaining({ cache: "no-store" }))
  })

  it("filters staff, searches invoices and paginates", async () => {
    render(<StatisticsDashboard />)
    await flushLoad()

    fireEvent.change(screen.getByLabelText("Nhân viên"), { target: { value: "staff-2" } })
    await flushLoad()
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("staffId=staff-2"), expect.objectContaining({ cache: "no-store" }))

    fireEvent.change(screen.getByLabelText("Tìm hóa đơn"), { target: { value: "HD-1" } })
    fireEvent.submit(screen.getByRole("button", { name: "Tìm kiếm" }).closest("form")!)
    await flushLoad()
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("search=HD-1"), expect.objectContaining({ cache: "no-store" }))

    fireEvent.click(screen.getByRole("button", { name: "Sau" }))
    await flushLoad()
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("page=2"), expect.objectContaining({ cache: "no-store" }))
  })

  it("renders empty and error states", async () => {
    fetchMock
      .mockResolvedValueOnce(response({
        ...statisticsResponse,
        data: { ...statisticsResponse.data, summary: { revenue: 0, commission: 0, invoiceCount: 0 }, buckets: buckets.map((bucket) => ({ ...bucket, revenue: 0, commission: 0, invoiceCount: 0 })), invoices: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
      }))
      .mockResolvedValueOnce(response({ success: false, error: { message: "Không thể tải thống kê." } }, false))

    render(<StatisticsDashboard />)
    await flushLoad()
    expect(screen.getByText("Chưa có hóa đơn phù hợp.")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Ngày" }))
    await flushLoad()
    expect(screen.getByText("Không thể tải thống kê.")).toBeInTheDocument()
    expect(screen.queryByText("Doanh thu và hoa hồng")).not.toBeInTheDocument()
  })

  it("does not let an older response overwrite a newer period", async () => {
    let resolveFirst: (value: Response) => void = () => undefined
    const firstResponse = new Promise<Response>((resolve) => { resolveFirst = resolve })
    const newerResponse = {
      ...statisticsResponse,
      data: {
        ...statisticsResponse.data,
        period: { ...statisticsResponse.data.period, type: "day", label: "Ngày 21/08/2026" },
        summary: { revenue: 2_000_000, commission: 200_000, invoiceCount: 2 },
      },
    }
    fetchMock.mockReset()
    fetchMock.mockReturnValueOnce(firstResponse).mockResolvedValueOnce(response(newerResponse))

    render(<StatisticsDashboard />)
    await flushLoad()
    fireEvent.click(screen.getByRole("button", { name: "Ngày" }))
    await flushLoad()
    expect(screen.getByText("Ngày 21/08/2026")).toBeInTheDocument()

    await act(async () => { resolveFirst(response(statisticsResponse)); await Promise.resolve() })

    expect(screen.getByText("Ngày 21/08/2026")).toBeInTheDocument()
    expect(screen.queryByText("Tháng 08/2026")).not.toBeInTheDocument()
  })
})
