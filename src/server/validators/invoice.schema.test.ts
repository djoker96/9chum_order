import { describe, expect, it } from "vitest"
import { createInvoiceSchema, updateInvoiceSchema } from "@/server/validators/invoice.schema"

const validInput = {
  customerName: "Nguyễn Văn A",
  phone: "0901234567",
  address: "Hà Nội",
  items: [{ productId: "product-1", quantity: 2 }],
  paymentMethod: "BANK_TRANSFER" as const,
  shippingMethod: "DELIVERY_APP" as const,
  shippingFee: 50_000,
  issueInvoice: false,
}

describe("createInvoiceSchema", () => {
  it("accepts a valid invoice payload", () => {
    expect(createInvoiceSchema.parse(validInput)).toMatchObject({
      ...validInput,
      discountType: "PERCENTAGE",
      discountValue: 0,
    })
  })

  it("accepts percentage and fixed-amount discounts", () => {
    expect(createInvoiceSchema.parse({ ...validInput, discountType: "PERCENTAGE", discountValue: 15 })).toMatchObject({
      discountType: "PERCENTAGE",
      discountValue: 15,
    })
    expect(createInvoiceSchema.parse({ ...validInput, discountType: "AMOUNT", discountValue: 50_000 })).toMatchObject({
      discountType: "AMOUNT",
      discountValue: 50_000,
    })
  })

  it("accepts an optional warehouse choice", () => {
    expect(createInvoiceSchema.parse({ ...validInput, warehouse: "L7-21" })).toMatchObject({ warehouse: "L7-21" })
  })

  it("requires invoice information when invoice issuance is enabled", () => {
    const result = createInvoiceSchema.safeParse({
      ...validInput,
      issueInvoice: true,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["invoiceInfo"])
    }
  })

  it("rejects quantities below one and negative shipping fees", () => {
    const result = createInvoiceSchema.safeParse({
      ...validInput,
      items: [{ productId: "product-1", quantity: 0 }],
      shippingFee: -1,
    })

    expect(result.success).toBe(false)
  })

  it("reports the discount value field for invalid discount input", () => {
    const percentageResult = createInvoiceSchema.safeParse({
      ...validInput,
      discountType: "PERCENTAGE",
      discountValue: 101,
    })
    const negativeResult = createInvoiceSchema.safeParse({
      ...validInput,
      discountType: "AMOUNT",
      discountValue: -1,
    })

    expect(percentageResult.success).toBe(false)
    expect(negativeResult.success).toBe(false)
    if (!percentageResult.success) expect(percentageResult.error.issues.some((issue) => issue.path.join(".") === "discountValue")).toBe(true)
    if (!negativeResult.success) expect(negativeResult.error.issues.some((issue) => issue.path.join(".") === "discountValue")).toBe(true)
  })

  it("does not accept client-provided calculated totals", () => {
    const result = createInvoiceSchema.parse({
      ...validInput,
      subtotal: 999_999,
      total: 999_999,
      discountAmount: 999_999,
    })

    expect(result).not.toHaveProperty("subtotal")
    expect(result).not.toHaveProperty("total")
    expect(result).not.toHaveProperty("discountAmount")
  })

  it("normalizes invoice information away when issuance is disabled", () => {
    const result = createInvoiceSchema.parse({
      ...validInput,
      issueInvoice: false,
      invoiceInfo: {
        companyName: "Should be removed",
        taxCode: "0012345678-001",
        address: "Hà Nội",
        email: "invoice@example.com",
      },
    })

    expect(result.invoiceInfo).toBeUndefined()
  })

  it("accepts VAT data and normalizes free shipping", () => {
    const result = createInvoiceSchema.parse({
      ...validInput,
      shippingMethod: "FREE",
      shippingFee: 50_000,
      issueInvoice: true,
      invoiceInfo: { companyName: "ABC", address: "Hà Nội", email: "invoice@example.com" },
    })

    expect(result.shippingFee).toBe(0)
    expect(result.invoiceInfo?.companyName).toBe("ABC")
  })

  it("accepts a historical item reference only when updating an invoice", () => {
    const update = updateInvoiceSchema.parse({
      ...validInput,
      items: [{ invoiceItemId: "invoice-item-1", quantity: 1 }],
    })

    expect(update.items).toEqual([{ invoiceItemId: "invoice-item-1", quantity: 1 }])
    expect(createInvoiceSchema.safeParse({ ...validInput, items: update.items }).success).toBe(false)
  })

  it.each([createInvoiceSchema, updateInvoiceSchema])("accepts optional tax codes and trims whitespace for create and update", (schema) => {
    const invoiceInfo = { companyName: "ABC", address: "Hà Nội", email: "invoice@example.com" }
    const payload = { ...validInput, issueInvoice: true, invoiceInfo }

    expect(schema.parse(payload).invoiceInfo?.taxCode).toBeUndefined()
    expect(schema.parse({ ...payload, invoiceInfo: { ...invoiceInfo, taxCode: " 0012345678-001 " } }).invoiceInfo?.taxCode).toBe("0012345678-001")
    expect(schema.parse({ ...payload, invoiceInfo: { ...invoiceInfo, taxCode: " " } }).invoiceInfo?.taxCode).toBe("")
    expect(schema.safeParse({ ...payload, invoiceInfo: { ...invoiceInfo, taxCode: "0".repeat(31) } }).success).toBe(false)
  })
})
