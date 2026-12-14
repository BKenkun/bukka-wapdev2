"use client"

import { Suspense, useState, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { useSession } from "next-auth/react"
import Link from "next/link"
import { toast } from "sonner"
import { safeParseJson } from "@/lib/safe-json"
import { useTranslations } from "@/components/locale-provider"

interface OrderData {
  id: string
  orderNumber: string
  status: string
  paymentStatus: string
  total: number
}

export default function CheckoutResultPage() {
  const tCommon = useTranslations("common")

  return (
    <Suspense
      fallback={
        <main className="flex-1 flex flex-col">
          <div className="w-full max-w-[800px] mx-auto px-4 md:px-8 pt-8 pb-12">
            <div className="text-center py-12" style={{ color: "var(--text-secondary)" }}>
              {tCommon("loading")}
            </div>
          </div>
        </main>
      }
    >
      <CheckoutResultContent />
    </Suspense>
  )
}

function CheckoutResultContent() {
  const t = useTranslations("checkout")
  const tCommon = useTranslations("common")
  const searchParams = useSearchParams()
  const { status: sessionStatus } = useSession()
  const orderNumber = searchParams.get("order")
  const status = searchParams.get("status")

  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    if (sessionStatus === "loading") return

    let active = true
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let attempts = 0

    const fetchOrder = async () => {
      if (!orderNumber || sessionStatus !== "authenticated") {
        if (active) setLoading(false)
        return
      }

      try {
        const res = await fetch(`/api/orders?orderNumber=${encodeURIComponent(orderNumber)}`, {
          credentials: "include",
        })
        if (res.ok && active) {
          const data = await safeParseJson<{ orders?: OrderData[] }>(res)
          const found: OrderData | undefined = data?.orders?.[0]
          if (found) {
            setOrder(found)
            if (status === "success" && found.paymentStatus !== "PAID" && attempts < 6) {
              attempts += 1
              pollTimer = setTimeout(fetchOrder, 2500)
            }
          }
        }
      } catch (error) {
        console.warn("Error fetching order:", error)
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchOrder()
    return () => {
      active = false
      if (pollTimer) clearTimeout(pollTimer)
    }
  }, [orderNumber, status, sessionStatus])

  const handleRetryPayment = async () => {
    if (!order) return
    setRetrying(true)

    try {
      const res = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ orderId: order.id }),
      })

      const data = await safeParseJson<{ payLink?: string; error?: string }>(res)

      if (res.ok && data?.payLink) {
        window.location.href = data.payLink
        return
      }

      toast.error(data?.error || t("errRetryPayment"))
    } catch (error) {
      console.warn("Error retrying payment:", error)
      toast.error(t("errRetryPayment"))
    } finally {
      setRetrying(false)
    }
  }

  if (loading) {
    return (
      <main className="flex-1 flex flex-col">
        <div className="w-full max-w-[800px] mx-auto px-4 md:px-8 pt-8 pb-12">
          <div className="text-center py-12" style={{ color: "var(--text-secondary)" }}>
            {tCommon("loading")}
          </div>
        </div>
      </main>
    )
  }

  // Success state
  if (status === "success") {
    return (
      <main className="flex-1 flex flex-col">
        <div className="w-full max-w-[800px] mx-auto px-4 md:px-8 pt-8 pb-12">
          <div className="text-center py-8">
            <div
              className="w-24 h-24 flex items-center justify-center mx-auto mb-8 animate-pulse"
              style={{ backgroundColor: "var(--success-color)" }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>

            <h1
              className="text-4xl font-bold mb-4 font-montserrat"
              style={{ color: "var(--text-primary)" }}
            >
              {t("thankYouTitle")}
            </h1>

            {order && (
              <div
                className="p-6 mb-8 text-left max-w-md mx-auto"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <p className="text-sm mb-2" style={{ color: "var(--cart-summary-label)" }}>
                  {t("orderNumberLabel")}
                </p>
                <p className="text-xl font-bold mb-4" style={{ color: "var(--text-primary)" }}>
                  {order.orderNumber}
                </p>
                <p className="text-sm mb-2" style={{ color: "var(--cart-summary-label)" }}>
                  {t("totalLabel")}
                </p>
                <p className="text-2xl font-bold" style={{ color: "var(--brand-color)" }}>
                  {order.total.toFixed(2)} €
                </p>
                <p className="text-sm mt-4" style={{ color: "var(--cart-summary-label)" }}>
                  {t("paymentStatusLabel")}
                </p>
                <p
                  className="text-sm font-medium"
                  style={{
                    color:
                      order.paymentStatus === "PAID"
                        ? "var(--success-color)"
                        : "var(--warning-color)",
                  }}
                >
                  {order.paymentStatus === "PAID" ? t("statusPaid") : t("statusProcessing")}
                </p>
              </div>
            )}

            <p className="mb-4 max-w-md mx-auto" style={{ color: "var(--cart-summary-label)" }}>
              {t("confirmationEmailShort")}
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/my-account/payment-history" className="btn-primary inline-block">
                {t("viewMyOrders")}
              </Link>
              <Link href="/shop" className="btn-secondary inline-block">
                {t("continueShopping")}
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  // Failed state
  if (status === "failed") {
    return (
      <main className="flex-1 flex flex-col">
        <div className="w-full max-w-[800px] mx-auto px-4 md:px-8 pt-8 pb-12">
          <div className="text-center py-8">
            <div
              className="w-24 h-24 flex items-center justify-center mx-auto mb-8"
              style={{ backgroundColor: "var(--error-color)" }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </div>

            <h1
              className="text-4xl font-bold mb-4 font-montserrat"
              style={{ color: "var(--text-primary)" }}
            >
              {t("paymentFailedTitle")}
            </h1>

            <p className="mb-8 max-w-md mx-auto" style={{ color: "var(--cart-summary-label)" }}>
              {t("paymentFailedDesc")}
            </p>

            {order && (
              <div
                className="p-6 mb-8 text-left max-w-md mx-auto"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <p className="text-sm mb-2" style={{ color: "var(--cart-summary-label)" }}>
                  {t("orderLabel")}
                </p>
                <p className="text-lg font-bold mb-2" style={{ color: "var(--text-primary)" }}>
                  {order.orderNumber}
                </p>
                <p className="text-sm mb-2" style={{ color: "var(--cart-summary-label)" }}>
                  {t("amountDueLabel")}
                </p>
                <p className="text-xl font-bold" style={{ color: "var(--brand-color)" }}>
                  {order.total.toFixed(2)} €
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              {order && (
                <button
                  onClick={handleRetryPayment}
                  disabled={retrying}
                  className="btn-primary"
                >
                  {retrying ? t("processing") : t("retryPayment")}
                </button>
              )}
              <Link href="/shop" className="btn-secondary inline-block">
                {t("backToShop")}
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  // Default / unknown state
  return (
    <main className="flex-1 flex flex-col">
      <div className="w-full max-w-[800px] mx-auto px-4 md:px-8 pt-8 pb-12">
        <div className="text-center py-12">
          <p style={{ color: "var(--text-secondary)" }}>
            {t("noOrderInfo")}
          </p>
          <Link href="/shop" className="btn-primary inline-block mt-4">
            {t("goToShop")}
          </Link>
        </div>
      </div>
    </main>
  )
}
