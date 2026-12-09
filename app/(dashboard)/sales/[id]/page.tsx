"use client";

import { use, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import InvoicePrint, { InvoiceData, InvoiceItem } from "@/components/InvoicePrint";
import { formatAmount } from "@/lib/utils";

interface SaleDetail {
  id: string;
  invoice_number: string;
  total: number;
  payment_method: string;
  reg_amount: number;
  created_at: string;
  clients: { name: string; code: string } | null;
  profiles: { full_name: string } | null;
  sale_items: {
    product_id: string;
    quantity: number;
    unit_price: number;
    total: number;
    products: { name: string } | null;
  }[] | null;
}

interface SaleRow {
  id: string;
  invoice_number: string;
  total: number;
  payment_method: string;
  reg_amount: number;
  created_at: string;
  clients: { name: string; code: string } | { name: string; code: string }[] | null;
  profiles: { full_name: string } | { full_name: string }[] | null;
  sale_items: {
    product_id: string;
    quantity: number;
    unit_price: number;
    total: number;
    products: { name: string } | { name: string }[] | null;
  }[] | null;
}

export default function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSale = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("sales")
        .select(`
          id,
          invoice_number,
          total,
          payment_method,
          reg_amount,
          created_at,
          clients:client_id (name, code),
          profiles:seller_id (full_name),
          sale_items (
            product_id,
            quantity,
            unit_price,
            total,
            products:product_id (name)
          )
        `)
        .eq("id", id)
        .single();

      if (error) throw error;
      const row = data as unknown as SaleRow;
      setSale({
        ...row,
        clients: Array.isArray(row.clients) ? row.clients[0] || null : row.clients,
        profiles: Array.isArray(row.profiles) ? row.profiles[0] || null : row.profiles,
        sale_items: row.sale_items?.map((item) => ({
          ...item,
          products: Array.isArray(item.products) ? item.products[0] || null : item.products,
        })) || null,
      });
    } catch (error) {
      console.error("Error fetching sale:", error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
     
    fetchSale();
  }, [fetchSale]);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("fr-FR");
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  };

  const buildInvoiceData = (): InvoiceData | null => {
    if (!sale) return null;

    const items: InvoiceItem[] = (sale.sale_items || []).map((item) => ({
      designation: item.products?.name || "Unknown",
      quantity: item.quantity,
      unitPrice: item.unit_price,
      total: item.total,
    }));

    return {
      invoiceNumber: sale.invoice_number,
      clientName: sale.clients?.name || "",
      clientCode: sale.clients?.code || "",
      items,
      total: sale.total,
      paymentMethod: sale.payment_method,
      paymentAmount: sale.reg_amount,
      sellerId: sale.profiles?.full_name || "",
      date: formatDate(sale.created_at),
      time: formatTime(sale.created_at),
    };
  };

  const handlePrint = () => {
    const printArea = document.getElementById("invoice-print-area");
    if (!printArea) return;

    const printWindow = window.open("", "_blank", "width=400,height=600");
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
        <head>
          <meta charset="UTF-8" />
          <title>Invoice Print</title>
          <style>
            @page { size: 80mm auto; margin: 0; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 12px; line-height: 1.4; color: #000; background: #fff;
              padding: 4mm; width: 80mm;
            }
            .receipt { width: 100%; }
            .center { text-align: center; }
            .right { text-align: right; }
            .left { text-align: left; }
            .bold { font-weight: bold; }
            .divider { border: none; border-top: 1px dashed #000; margin: 4px 0; }
            .divider-solid { border: none; border-top: 1px solid #000; margin: 4px 0; }
            .divider-dots { border: none; border-top: 1px dotted #000; margin: 4px 0; }
            table { width: 100%; border-collapse: collapse; margin: 4px 0; }
            th, td { text-align: right; padding: 2px 0; vertical-align: top; }
            .footer { margin-top: 8px; font-size: 11px; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>${printArea.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-background" dir="rtl">
        <PdaHeader maxWidthClass="max-w-6xl" backHref="/sales" />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="mb-4 text-lg font-medium text-foreground">جاري التحميل...</div>
          </div>
        </div>
      </div>
    );
  }

  if (!sale) {
    return (
      <div className="min-h-screen flex flex-col bg-background" dir="rtl">
        <PdaHeader maxWidthClass="max-w-6xl" backHref="/sales" />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="mb-4 text-lg font-medium text-foreground">الفاتورة غير موجودة</div>
            <Link href="/sales">
              <Button>العودة إلى المبيعات</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const invoiceData = buildInvoiceData();

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <PdaHeader
        title={`Facture ${sale.invoice_number}`}
        maxWidthClass="max-w-6xl"
        backHref="/sales"
        actions={
          invoiceData ? (
            <button
              type="button"
              onClick={handlePrint}
              className={POS_HEADER_ICON_BTN_CLASS}
              title="طباعة"
            >
              <Printer className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />
      <div className="mx-auto max-w-6xl p-4 md:p-8">

        <Card>
          <CardHeader>
            <CardTitle>معلومات الفاتورة</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="text-sm text-zinc-500">العميل</div>
                <div className="font-medium">{sale.clients?.name || "غير معروف"}</div>
                <div className="text-sm text-zinc-500">Code: {sale.clients?.code || ""}</div>
              </div>
              <div>
                <div className="text-sm text-zinc-500">التاريخ</div>
                <div className="font-medium">{formatDate(sale.created_at)}</div>
                <div className="text-sm text-zinc-500">{formatTime(sale.created_at)}</div>
              </div>
              <div>
                <div className="text-sm text-zinc-500">طريقة الدفع</div>
                <div className="font-medium">
                  {sale.payment_method === "cash" ? "نقدي" : sale.payment_method === "cheque" ? "شيك" : sale.payment_method === "credit" ? "آجل" : sale.payment_method}
                </div>
              </div>
              <div>
                <div className="text-sm text-zinc-500">البائع</div>
                <div className="font-medium">{sale.profiles?.full_name || "غير معروف"}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>المنتجات</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-zinc-50 dark:bg-zinc-800">
                    <th className="px-4 py-2 text-right font-medium">المنتج</th>
                    <th className="px-4 py-2 text-center font-medium">الكمية</th>
                    <th className="px-4 py-2 text-right font-medium">السعر</th>
                    <th className="px-4 py-2 text-right font-medium">المجموع</th>
                  </tr>
                </thead>
                <tbody>
                  {(sale.sale_items || []).map((item, index) => (
                    <tr key={index} className="border-b">
                      <td className="px-4 py-3">{item.products?.name || "Unknown"}</td>
                      <td className="px-4 py-3 text-center">{item.quantity}</td>
                      <td className="px-4 py-3 text-right">{formatAmount(item.unit_price)}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatAmount(item.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-zinc-50 dark:bg-zinc-800 font-bold">
                    <td colSpan={3} className="px-4 py-2 text-right">
                      المجموع الكلي
                    </td>
                    <td className="px-4 py-2 text-right">{formatAmount(sale.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>

        {invoiceData && (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>إيصال الطباعة</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoicePrint data={invoiceData} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}