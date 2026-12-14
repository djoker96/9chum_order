import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { InvoiceForm } from "@/components/invoice/invoice-form"

function response(payload: unknown, ok = true): Response {
  return { ok, json: async () => payload } as Response
}

function htmlResponse(status = 405): Response {
  return {
    ok: false,
    status,
    headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
    json: async () => { throw new SyntaxError(`Unexpected token '<', "<!DOCTYPE "... is not valid JSON`) },
  } as unknown as Response
}

function chooseOpenOption(optionName: string): void {
  const option = screen.getByRole("option", { name: optionName })
  fireEvent.pointerDown(option, { pointerType: "mouse" })
  fireEvent.mouseUp(option)
  fireEvent.click(option)
}

function chooseOption(trigger: HTMLElement, optionName: string): void {
  fireEvent.click(trigger)
  chooseOpenOption(optionName)
}

const products = [
  { id: "tao-700", externalId: "Tao700", name: "Rượu táo mèo", volume: "700 ml", concentration: "25", price: 242000, isActive: true },
  { id: "tao-3l-19", externalId: "z", name: "Rượu táo mèo", volume: "3 lít", concentration: "19", price: 341000, isActive: true },
  { id: "tao-3l-25", externalId: "Tao3l_25", name: "Rượu táo mèo", volume: "3 lít", concentration: "25", price: 409000, isActive: true },
  { id: "tao-18l-19", externalId: "Tao18l_19", name: "Rượu táo mèo", volume: "18 lít", concentration: "19", price: 1870000, isActive: true },
  { id: "tao-18l-25", externalId: "Tao18l_25", name: "Rượu táo mèo", volume: "18 lít", concentration: "25", price: 2200000, isActive: true },
]

describe("InvoiceForm product selectors", () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("PointerEvent", MouseEvent)
    fetchMock.mockResolvedValue(response({
      success: true,
      data: { products },
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("shows every Táo mèo volume and concentration from the synced catalog", async () => {
    render(<InvoiceForm />)

    const productRow = await waitFor(() => {
      const row = document.querySelector(".product-row")
      if (!(row instanceof HTMLElement)) throw new Error("Product row is not rendered yet")
      return row
    })

    chooseOption(within(productRow).getByRole("combobox", { name: "Tên sản phẩm" }), "Rượu táo mèo")

    fireEvent.click(within(productRow).getByRole("combobox", { name: "Thể tích" }))
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["700 ml", "3 lít", "18 lít"])
    chooseOpenOption("3 lít")

    fireEvent.click(within(productRow).getByRole("combobox", { name: "Nồng độ" }))
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["19", "25"])
    chooseOpenOption("25")

    expect(screen.getByTestId("invoice-preview")).toContainHTML("409.000đ")
  })

  it("allows selecting a product that has no concentration", async () => {
    fetchMock.mockResolvedValueOnce(response({
      success: true,
      data: {
        products: [{
          id: "bong-415",
          externalId: "Bong_415",
          name: "Bỗng nấu ăn 9Chum",
          volume: "415 ml",
          concentration: "",
          price: 31000,
          isActive: true,
        }],
      },
    }))

    render(<InvoiceForm />)

    const productRow = await waitFor(() => {
      const row = document.querySelector(".product-row")
      if (!(row instanceof HTMLElement)) throw new Error("Product row is not rendered yet")
      return row
    })

    chooseOption(within(productRow).getByRole("combobox", { name: "Tên sản phẩm" }), "Bỗng nấu ăn 9Chum")
    chooseOption(within(productRow).getByRole("combobox", { name: "Thể tích" }), "415 ml")
    chooseOption(within(productRow).getByRole("combobox", { name: "Nồng độ" }), "Không áp dụng")

    expect(screen.getByTestId("invoice-preview")).toContainHTML("31.000đ")
  })

  it("renders larger, easier-to-tap product selectors and menu options", async () => {
    render(<InvoiceForm />)

    const productRow = await waitFor(() => {
      const row = document.querySelector(".product-row")
      if (!(row instanceof HTMLElement)) throw new Error("Product row is not rendered yet")
      return row
    })

    for (const label of ["Tên sản phẩm", "Thể tích", "Nồng độ"]) {
      expect(within(productRow).getByRole("combobox", { name: label })).toHaveClass("h-11", "text-sm")
    }

    fireEvent.click(within(productRow).getByRole("combobox", { name: "Tên sản phẩm" }))
    expect(screen.getAllByRole("option")[0]).toHaveClass("min-h-10", "text-sm")
  })

  it("shows a success modal after creating an invoice and resets for a new order", async () => {
    const invoice = {
      id: "invoice-created",
      invoiceNumber: "HD-21082026-0001",
      customerName: "Khách mới",
      phone: "0900000001",
      address: "Hà Nội",
      warehouse: null,
      paymentMethod: "BANK_TRANSFER",
      shippingMethod: "FREE",
      shippingFee: 0,
      subtotal: 242000,
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountAmount: 0,
      total: 242000,
      note: null,
      issueInvoice: true,
      companyName: "ABC",
      taxCode: "0012345678-001",
      invoiceAddress: "Hà Nội",
      invoiceEmail: "invoice@example.com",
      status: "CONFIRMED",
      createdAt: "2026-08-21T00:00:00.000Z",
      items: [{ id: "item-created", productId: "tao-700", productName: "Rượu táo mèo", volume: "700 ml", concentration: "25", unitPrice: 242000, quantity: 1, lineTotal: 242000 }],
    }
    fetchMock.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/invoices" && options?.method === "POST") return Promise.resolve(response({ success: true, data: { invoice } }))
      return Promise.resolve(response({ success: true, data: { products } }))
    })

    render(<InvoiceForm />)

    const productRow = await waitFor(() => {
      const row = document.querySelector(".product-row")
      if (!(row instanceof HTMLElement)) throw new Error("Product row is not rendered yet")
      return row
    })
    fireEvent.change(screen.getByLabelText("Tên khách hàng"), { target: { value: "Khách mới" } })
    fireEvent.change(screen.getByLabelText("Số điện thoại"), { target: { value: "0900000001" } })
    fireEvent.change(screen.getByLabelText("Địa chỉ giao hàng"), { target: { value: "Hà Nội" } })
    chooseOption(within(productRow).getByRole("combobox", { name: "Tên sản phẩm" }), "Rượu táo mèo")
    chooseOption(within(productRow).getByRole("combobox", { name: "Thể tích" }), "700 ml")
    chooseOption(within(productRow).getByRole("combobox", { name: "Nồng độ" }), "25")
    expect(screen.queryByLabelText("Mã số thuế")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("radio", { name: "Có" }))
    fireEvent.change(screen.getByLabelText("Tên đơn vị"), { target: { value: "ABC" } })
    fireEvent.change(screen.getByLabelText("Mã số thuế"), { target: { value: "0012345678-001" } })
    fireEvent.change(screen.getByLabelText("Địa chỉ xuất hóa đơn"), { target: { value: "Hà Nội" } })
    fireEvent.change(screen.getByLabelText("Email xuất hóa đơn"), { target: { value: "invoice@example.com" } })
    expect(screen.getByTestId("invoice-preview")).toHaveTextContent("Mã số thuế: 0012345678-001")
    fireEvent.click(screen.getByRole("button", { name: "Tạo hóa đơn" }))

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByRole("heading", { name: "Tạo đơn hoàn tất" })).toBeVisible()
    expect(dialog).toHaveTextContent("HD-21082026-0001")
    const createCall = fetchMock.mock.calls.find(([url, options]) => url === "/api/invoices" && options?.method === "POST")
    expect(JSON.parse(createCall?.[1]?.body as string).invoiceInfo.taxCode).toBe("0012345678-001")
    expect(within(dialog).getByRole("button", { name: "Xem chi tiết" })).toHaveAttribute("href", "/invoices/invoice-created")
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo đơn mới" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(screen.getByLabelText("Tên khách hàng")).toHaveValue("")
    fireEvent.click(screen.getByRole("radio", { name: "Có" }))
    expect(screen.getByLabelText("Mã số thuế")).toHaveValue("")
  })

  it("updates through the POST fallback when PATCH receives an HTML response", async () => {
    const invoice = {
      id: "invoice-1",
      invoiceNumber: "HD-20082026-0001",
      customerName: "Khách cũ",
      phone: "0901234567",
      address: "Hà Nội",
      warehouse: null,
      paymentMethod: "BANK_TRANSFER",
      shippingMethod: "FREE",
      shippingFee: 0,
      subtotal: 242000,
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountAmount: 0,
      total: 242000,
      note: null,
      issueInvoice: false,
      companyName: null,
      invoiceAddress: null,
      invoiceEmail: null,
      status: "CONFIRMED",
      createdAt: "2026-08-20T00:00:00.000Z",
      items: [{ id: "item-1", productId: "tao-700", productName: "Rượu táo mèo", volume: "700 ml", concentration: "25", unitPrice: 242000, quantity: 1, lineTotal: 242000 }],
    }
    fetchMock.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/invoices/invoice-1" && options?.method === "PATCH") return Promise.resolve(htmlResponse())
      if (url === "/api/invoices/invoice-1?action=update" && options?.method === "POST") return Promise.resolve(response({ success: true, data: { invoice } }))
      if (url === "/api/invoices/invoice-1") return Promise.resolve(response({ success: true, data: { invoice } }))
      return Promise.resolve(response({ success: true, data: { products } }))
    })

    render(<InvoiceForm invoiceId="invoice-1" />)

    expect(await screen.findByRole("heading", { name: "Sửa hóa đơn" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }))

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url, options]) => url === "/api/invoices/invoice-1?action=update" && options?.method === "POST")).toBe(true)
      expect(fetchMock.mock.calls.some(([url, options]) => url === "/api/invoices/invoice-1" && options?.method === "PATCH")).toBe(false)
    })
    expect(await screen.findByText("Đã cập nhật")).toBeVisible()
    expect(screen.queryByText(/Unexpected token/)).not.toBeInTheDocument()
  })

  it("loads an existing invoice and saves it through the POST fallback", async () => {
    const invoice = {
      id: "invoice-1",
      invoiceNumber: "HD-20082026-0001",
      customerName: "Khách cũ",
      phone: "0901234567",
      address: "Hà Nội",
      warehouse: "L7-21",
      paymentMethod: "BANK_TRANSFER",
      shippingMethod: "FREE",
      shippingFee: 0,
      subtotal: 280000,
      discountType: "PERCENTAGE",
      discountValue: 0,
      discountAmount: 0,
      total: 280000,
      note: null,
      issueInvoice: true,
      companyName: "ABC",
      taxCode: "0012345678-001",
      invoiceAddress: "Hà Nội",
      invoiceEmail: "invoice@example.com",
      status: "CONFIRMED",
      createdAt: "2026-08-20T00:00:00.000Z",
      items: [
        { id: "item-1", productId: "tao-700", productName: "Rượu táo mèo", volume: "700 ml", concentration: "25", unitPrice: 200000, quantity: 1, lineTotal: 200000 },
        { id: "item-2", productId: null, productName: "Sản phẩm đã xóa", volume: "500 ml", concentration: "20", unitPrice: 80000, quantity: 1, lineTotal: 80000 },
      ],
    }
    fetchMock.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/invoices/invoice-1?action=update" && options?.method === "POST") {
        return Promise.resolve(response({ success: true, data: { invoice: { ...invoice, customerName: "Khách mới" } } }))
      }
      if (url === "/api/invoices/invoice-1") return Promise.resolve(response({ success: true, data: { invoice } }))
      return Promise.resolve(response({ success: true, data: { products } }))
    })

    render(<InvoiceForm invoiceId="invoice-1" />)

    expect(await screen.findByRole("heading", { name: "Sửa hóa đơn" })).toBeInTheDocument()
    expect(screen.getByLabelText("Tên khách hàng")).toHaveValue("Khách cũ")
    expect(screen.getByTestId("invoice-preview")).toHaveTextContent("200.000đ")
    expect(screen.getByTestId("invoice-preview")).toHaveTextContent("Sản phẩm đã xóa")
    expect(screen.getByLabelText("Mã số thuế")).toHaveValue("0012345678-001")
    fireEvent.change(screen.getByLabelText("Mã số thuế"), { target: { value: "0012345678-002" } })
    fireEvent.change(screen.getByLabelText("Tên khách hàng"), { target: { value: "Khách mới" } })
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }))

    await waitFor(() => {
      const updateCall = fetchMock.mock.calls.find(([url, options]) => url === "/api/invoices/invoice-1?action=update" && options?.method === "POST")
      expect(updateCall).toBeDefined()
      expect(JSON.parse(updateCall?.[1]?.body as string)).toMatchObject({
        customerName: "Khách mới",
        invoiceInfo: expect.objectContaining({ taxCode: "0012345678-002" }),
        items: [{ productId: "tao-700", quantity: 1 }, { invoiceItemId: "item-2", quantity: 1 }],
      })
    })

    expect(await screen.findByText("Đã cập nhật")).toBeVisible()
    const successDialog = screen.getByRole("dialog")
    expect(within(successDialog).getByRole("heading", { name: "Cập nhật đơn hoàn tất" })).toBeVisible()
    expect(within(successDialog).getByRole("button", { name: "Xem chi tiết" })).toHaveAttribute("href", "/invoices/invoice-1")
    expect(within(successDialog).getByRole("button", { name: "Tạo đơn mới" })).toHaveAttribute("href", "/invoices/create")
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    fireEvent.change(screen.getByLabelText("Số điện thoại"), { target: { value: "0987654321" } })
    expect(screen.queryByText("Đã cập nhật")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }))
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url, options]) => url === "/api/invoices/invoice-1?action=update" && options?.method === "POST")).toHaveLength(2))
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole("button", { name: "Thêm sản phẩm" }))
    const newProductRow = document.querySelectorAll(".product-row")[2] as HTMLElement
    fireEvent.click(within(newProductRow).getByRole("combobox", { name: "Tên sản phẩm" }))
    expect(screen.queryByRole("option", { name: "Sản phẩm đã xóa" })).not.toBeInTheDocument()
  })
})
