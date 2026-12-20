"use client";

import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/utils";
import type { Invoice } from "@/lib/types/sales";
import {
  printViaWebBluetooth,
  openPrintWindow,
  type ThermalReceiptData,
} from "@/lib/print/thermalPrinter";
import {
  buildInvoiceWhatsAppMessage,
  getWhatsAppUrl,
} from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";

const fmt = (n: number) => formatAmount(n);

export interface SaleReceiptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  isAr: boolean;
}

function buildReceiptData(invoice: Invoice, isAr: boolean): ThermalReceiptData {
  const now = new Date();
  const dateStr = now.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const timeStr = now.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return {
    invoiceNumber: invoice.invoice_number,
    header: "SALGES Mobile — Distribution",
    clientCode: invoice.client.code,
    clientName: invoice.client.name,
    items: invoice.items.map((it) => ({
      code: it.product?.code || it.product_id,
      designation: it.product?.designation || "",
      quantity: it.quantity,
      unitPrice: it.unit_price,
      total: it.total,
    })),
    totalArticles: invoice.items.reduce((s, it) => s + it.quantity, 0),
    exchangeItems: (invoice.exchange_items || []).map((ex) => ({
      code: ex.code,
      designation: ex.designation,
      quantity: ex.quantity,
      unitPrice: ex.unit_price,
      total: ex.total,
      reason: ex.reason,
    })),
    grossTotal:
      invoice.gross_total ?? invoice.total + Number(invoice.exchange_total || 0),
    exchangeTotal: Number(invoice.exchange_total || 0),
    total: invoice.total,
    discount: invoice.discount,
    paymentMethod: invoice.payment_method,
    paymentAmount: invoice.reg_amount,
    balanceDue: invoice.balance_due,
    sellerCode: invoice.seller.seller_code,
    sellerName: invoice.seller.full_name,
    casiersDelivered: invoice.casiers_delivered,
    casiersReturned: invoice.casiers_returned,
    casiersBalance: invoice.casiers_balance_after,
    date: dateStr,
    time: timeStr,
    signature: invoice.signature || null,
    footer: isAr
      ? "SALGES — شكراً لثقتكم"
      : "SALGES — Merci de votre confiance",
  };
}

export function SaleReceiptModal({
  open,
  onOpenChange,
  invoice,
  isAr,
}: SaleReceiptModalProps) {
  if (!invoice) return null;

  const now = new Date();
  const dateStr = now.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const timeStr = now.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const handlePrintBluetooth = async () => {
    const data = buildReceiptData(invoice, isAr);
    try {
      await printViaWebBluetooth(data);
      toast.success(isAr ? "تم الإرسال للطابعة" : "Envoyé à l'imprimante");
    } catch {
      toast.error(isAr ? "فشل الطباعة" : "Échec de l'impression");
    }
  };

  const handlePrintWindow = () => {
    const data = buildReceiptData(invoice, isAr);
    openPrintWindow(data);
  };

  const handleShareWhatsApp = () => {
    const msg = buildInvoiceWhatsAppMessage(invoice, isAr);
    const url = getWhatsAppUrl(invoice.client.phone, msg);
    window.open(url, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[360px] font-pda">
        <DialogHeader>
          <DialogTitle className="text-center text-lg font-bold">
            {isAr ? "وصل تسليم SALGES" : "Bon de Livraison SALGES"}
          </DialogTitle>
        </DialogHeader>

        <div className="rounded border border-zinc-300 bg-white p-4 text-xs leading-tight">
          <p className="text-center font-bold">
            {isAr ? "** نسخة وصل **" : "**Duplicata**"}
          </p>
          <p className="text-center font-bold">SALGES.COM</p>
          <p className="text-center">
            {isAr ? "رقم :" : "N :"} {invoice.invoice_number}
          </p>
          <p className="text-center">
            {isAr ? "الزبون :" : "Client :"} {invoice.client.name}
          </p>
          <p className="text-center">
            {isAr ? "الرمز :" : "Code:"} {invoice.client.code}
          </p>
          <hr className="my-2 border-zinc-300" />
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-zinc-300">
                <th className="pb-1 pr-2">
                  {isAr ? "المنتج" : "Désignation"}
                </th>
                <th className="pb-1 pr-2 text-center">
                  {isAr ? "الكمية" : "QT"}
                </th>
                <th className="pb-1 text-right">{isAr ? "الثمن" : "*PU"}</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((it) => (
                <tr key={it.id}>
                  <td className="py-0.5 pr-2">
                    {it.product?.designation ?? it.product_id}
                  </td>
                  <td className="py-0.5 pr-2 text-center">{it.quantity}</td>
                  <td className="py-0.5 text-right">{fmt(it.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <hr className="my-2 border-zinc-300" />
          {(invoice.exchange_items && invoice.exchange_items.length > 0) ||
          (invoice.exchange_total || 0) > 0 ? (
            <div className="mb-2 rounded border border-rose-200 bg-rose-50/60 p-2 text-[11px] text-rose-800">
              <p className="font-bold mb-1">
                {isAr
                  ? "♻️ التبديل / التوالف المخصومة (-):"
                  : "♻️ Change / Avaries déduits (-):"}
              </p>
              {(invoice.exchange_items || []).map((ex) => (
                <div key={ex.id} className="flex justify-between gap-1">
                  <span className="truncate">
                    {ex.designation} ({ex.reason})
                  </span>
                  <span className="shrink-0 font-bold font-mono">
                    -{ex.quantity} × {fmt(ex.unit_price)} = -{fmt(ex.total)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          {(invoice.exchange_total || 0) > 0 && (
            <div className="space-y-0.5 text-center text-xs mb-1">
              <p className="text-zinc-600 font-semibold">
                {isAr ? "المجموع قبل التبديل :" : "Total Brut :"}{" "}
                {fmt(
                  invoice.gross_total ??
                    invoice.total + Number(invoice.exchange_total || 0)
                )}{" "}
                DH
              </p>
              <p className="text-rose-700 font-bold">
                {isAr ? "قيمة التبديل المخصومة :" : "Change Déduit :"}{" "}
                -{fmt(invoice.exchange_total || 0)} DH
              </p>
            </div>
          )}
          <p className="text-center font-bold text-base">
            {(invoice.exchange_total || 0) > 0
              ? `${isAr ? "الصافي للأداء :" : "Net à Payer :"} ${fmt(invoice.total)} DH`
              : `${isAr ? "المجموع :" : "Total :"} ${fmt(invoice.total)}`}
          </p>
          {(invoice.casiers_delivered !== undefined ||
            invoice.casiers_returned !== undefined ||
            invoice.casiers_balance_after !== undefined) && (
            <div className="mt-2 pt-1.5 border-t border-dashed border-zinc-300 text-[11px] text-zinc-700 bg-blue-50/50 p-1.5 rounded">
              <p className="font-bold text-center text-blue-900 mb-0.5">
                {isAr ? "📦 الصناديق البلاستيكية" : "📦 الصناديق و التغليف"}
              </p>
              <div className="flex justify-between font-mono text-[11px]">
                <span>
                  {isAr ? "مسلّمة:" : "Livrés:"}{" "}
                  <strong>{invoice.casiers_delivered ?? 0}</strong>
                </span>
                <span>
                  {isAr ? "مسترجعة:" : "Rendus:"}{" "}
                  <strong>{invoice.casiers_returned ?? 0}</strong>
                </span>
                <span>
                  {isAr ? "الرصيد:" : "Solde:"}{" "}
                  <strong className="text-blue-700">
                    {invoice.casiers_balance_after ?? 0}
                  </strong>
                </span>
              </div>
            </div>
          )}
          <p className="mt-2">
            {isAr ? "البائع :" : "Vendeur :"} {invoice.seller.seller_code}
          </p>
          <p>
            {dateStr} {timeStr}
          </p>
          {invoice.signature && (
            <div className="mt-2 pt-2 border-t border-dashed border-zinc-300 text-center">
              <p className="text-[10px] text-zinc-500 font-semibold mb-1">
                {isAr ? "توقيع الزبون (إلكتروني)" : "Émargement Client (Digital)"}
              </p>
              <img
                src={invoice.signature}
                alt="Signature"
                className="mx-auto max-h-12 border border-zinc-200 rounded bg-white p-0.5 object-contain"
              />
            </div>
          )}
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            onClick={handlePrintBluetooth}
            className="flex items-center justify-center gap-1.5 rounded bg-sky-700 px-3 py-2 text-xs font-bold text-white"
          >
            Bluetooth
          </Button>
          <Button
            type="button"
            onClick={handlePrintWindow}
            className="flex items-center justify-center gap-1.5 rounded bg-zinc-800 px-3 py-2 text-xs font-bold text-white"
          >
            58mm / 80mm
          </Button>
          <Button
            type="button"
            onClick={handleShareWhatsApp}
            className="flex items-center justify-center gap-1.5 rounded bg-[#25D366] hover:bg-[#1ebe5d] px-3 py-2 text-xs font-bold text-white shadow-2xs"
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" />
            WhatsApp
          </Button>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex items-center justify-center gap-1.5 rounded bg-green-600 px-3 py-2 text-xs font-bold text-white"
          >
            <CheckCircle2 className="h-4 w-4" />
            {isAr ? "موافق" : "OK"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default SaleReceiptModal;
