"use client";

import { useState, useEffect } from "react";
import { ClientDetailData } from "@/types";
import AccountStatementPrint from "@/components/client-account-statement-print";
import PaymentForm from "@/components/client-payment-form";
import { ArrowLeft, User, Phone, MapPin, Building2, FileText, DollarSign, Receipt, History } from "lucide-react";
import Link from "next/link";
import { formatAmount, formatPhone } from "@/lib/utils";

async function getClientData(id: string): Promise<ClientDetailData | null> {
  try {
    const res = await fetch(`/api/clients/${id}`, {
      cache: "no-store",
    });

    if (!res.ok) {
      return null;
    }

    return res.json();
  } catch {
    return null;
  }
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [id, setId] = useState<string>("");
  const [data, setData] = useState<ClientDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (clientId: string) => {
    setLoading(true);
    setError(null);
    const result = await getClientData(clientId);
    setData(result);
    setLoading(false);
  };

  useEffect(() => {
    params.then((p) => {
      setId(p.id);
      loadData(p.id);
    });
  }, [params]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-4 md:p-8" dir="rtl">
        <div className="mx-auto max-w-4xl">
          <div className="mb-6 flex items-center gap-4">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-2xl font-bold text-foreground">تفاصيل العميل</h1>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-zinc-500 dark:text-zinc-400">جاري التحميل...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background p-4 md:p-8" dir="rtl">
        <div className="mx-auto max-w-4xl">
          <div className="mb-6 flex items-center gap-4">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-2xl font-bold text-foreground">تفاصيل العميل</h1>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-zinc-500 dark:text-zinc-400">{error || "العميل غير موجود"}</p>
          </div>
        </div>
      </div>
    );
  }

  const { client, invoices, payments, balance } = data;

  const statementData = {
    client: {
      id: client.id,
      name: client.name,
      phone: client.phone,
      sector: client.sector,
      address: client.address,
      ice: client.ice,
    },
    invoices: invoices.map((inv) => ({
      invoice_number: inv.id.slice(0, 8),
      date: inv.sale_date,
      total: Number(inv.total),
    })),
    payments: payments.map((pay) => ({
      date: pay.date,
      amount: Number(pay.amount),
    })),
    balance,
    generatedAt: new Date().toISOString(),
  };

  return (
    <div className="min-h-screen bg-background p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center gap-4">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <User className="h-6 w-6" />
            {client.name}
          </h1>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 text-lg font-semibold text-foreground flex items-center gap-2">
              <User className="h-5 w-5" />
              معلومات العميل
            </h2>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <User className="mt-0.5 h-4 w-4 text-zinc-500" />
                <div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">الاسم</p>
                  <p className="text-sm font-medium text-foreground">{client.name}</p>
                </div>
              </div>
              {client.phone && (
                <div className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 text-zinc-500" />
                  <div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">الهاتف</p>
                    <p className="text-sm font-medium text-foreground" dir="ltr">{formatPhone(client.phone)}</p>
                  </div>
                </div>
              )}
              {client.sector && (
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-4 w-4 text-zinc-500" />
                  <div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">القطاع</p>
                    <p className="text-sm font-medium text-foreground">{client.sector}</p>
                  </div>
                </div>
              )}
              {client.address && (
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 text-zinc-500" />
                  <div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">العنوان</p>
                    <p className="text-sm font-medium text-foreground">{client.address}</p>
                  </div>
                </div>
              )}
              {client.ice && (
                <div className="flex items-start gap-3">
                  <FileText className="mt-0.5 h-4 w-4 text-zinc-500" />
                  <div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">ICE</p>
                    <p className="text-sm font-medium text-foreground" dir="ltr">{client.ice}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 text-lg font-semibold text-foreground flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              الرصيد الحالي
            </h2>
            <div className={`text-3xl font-bold ${balance >= 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}>
              {formatAmount(Math.abs(balance))} درهم
            </div>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {balance >= 0 ? "على العميل" : "للعميل"}
            </p>
            <div className="mt-6">
              <PaymentForm clientId={client.id} onPaymentRecorded={() => loadData(id)} />
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 text-lg font-semibold text-foreground flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              الفواتير
            </h2>
            {invoices.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">لا توجد فواتير</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800">
                      <th className="pb-2 text-right font-medium text-zinc-500 dark:text-zinc-400">رقم الفاتورة</th>
                      <th className="pb-2 text-right font-medium text-zinc-500 dark:text-zinc-400">التاريخ</th>
                      <th className="pb-2 text-left font-medium text-zinc-500 dark:text-zinc-400">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.id} className="border-b border-zinc-100 dark:border-zinc-800 last:border-0">
                        <td className="py-2 text-foreground">{invoice.id.slice(0, 8)}</td>
                        <td className="py-2 text-foreground">{formatDate(invoice.sale_date)}</td>
                        <td className="py-2 text-left text-foreground">{formatAmount(Number(invoice.total))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 text-lg font-semibold text-foreground flex items-center gap-2">
              <History className="h-5 w-5" />
              المدفوعات الأخيرة
            </h2>
            {payments.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">لا توجد مدفوعات</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800">
                      <th className="pb-2 text-right font-medium text-zinc-500 dark:text-zinc-400">التاريخ</th>
                      <th className="pb-2 text-left font-medium text-zinc-500 dark:text-zinc-400">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, 10).map((payment) => (
                      <tr key={payment.id} className="border-b border-zinc-100 dark:border-zinc-800 last:border-0">
                        <td className="py-2 text-foreground">{formatDate(payment.date)}</td>
                        <td className="py-2 text-left text-foreground">{formatAmount(Number(payment.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6">
          <AccountStatementPrint data={statementData} />
        </div>
      </div>
    </div>
  );
}