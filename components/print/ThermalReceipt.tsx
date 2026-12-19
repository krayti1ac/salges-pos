"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Printer, Bluetooth, X, Share2, FileText } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { formatAmount } from "@/lib/utils"
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter"
import { generateReceiptText, printViaWebBluetooth } from "@/lib/print/thermalPrinter"
import { printInvoiceToPDF } from "@/lib/print/pdfGenerator"
import { getWhatsAppUrl } from "@/lib/whatsapp"
import WhatsAppIcon from "@/components/common/WhatsAppIcon"
import { useLanguage } from "@/lib/context/LanguageContext"

interface ThermalReceiptProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  data: ThermalReceiptData
}

const FALLBACK_FOOTER = "Quartier olad mimoun rue 8 n24 nador / Tel : 0536 60 00 45 / 0668 80 64 00"

export default function ThermalReceipt({ open, onOpenChange, data }: ThermalReceiptProps) {
  const [bluetoothPrinting, setBluetoothPrinting] = useState(false)
  const { language } = useLanguage()
  const isAr = language === "ar"

  const receiptText = generateReceiptText(
    {
      ...data,
      footer: data.footer || FALLBACK_FOOTER,
    },
    32
  )

  const handleBrowserPrint = () => {
    const receiptData: ThermalReceiptData = {
      ...data,
      footer: data.footer || FALLBACK_FOOTER,
    }

    const lines = receiptText.split("\n")
    const receiptHtml = lines
      .map((line) => `<div style="font-family:'Courier New',Courier,monospace;font-size:11px;line-height:1.3;white-space:pre;">${escapeHtml(line)}</div>`)
      .join("")

    const printWindow = window.open("", "_blank", "width=320,height=600")
    if (!printWindow) {
      window.print()
      return
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
        <head>
          <meta charset="UTF-8" />
          <title>Ticket ${receiptData.invoiceNumber}</title>
          <style>
            @page { size: 58mm auto; margin: 0; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: "Courier New", Courier, "JetBrains Mono", monospace;
              font-size: 11px; line-height: 1.3; color: #000; background: #fff;
              padding: 3mm; width: 58mm;
            }
            div { white-space: pre; overflow: hidden; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>${receiptHtml}</body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  const handleBluetoothPrint = async () => {
    setBluetoothPrinting(true)
    try {
      const receiptData: ThermalReceiptData = {
        ...data,
        footer: data.footer || FALLBACK_FOOTER,
      }
      await printViaWebBluetooth(receiptData)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur d'impression"
      if (message.includes("non selectionne") || message.includes("NotFoundError")) {
        // user cancelled
      } else {
        toast.error(message)
      }
    } finally {
      setBluetoothPrinting(false)
    }
  }

  const handleWhatsAppShare = () => {
    let msg = `🥛 *CENTRALE DANONE — SALGES* 🥛\n`
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `📄 *Bon de Livraison N°:* \`${data.invoiceNumber}\`\n`
    msg += `👤 *Client:* ${data.clientName} (#${data.clientCode})\n`
    msg += `🚚 *Vendeur:* ${data.sellerName || data.sellerCode}\n`
    msg += `📅 *Date:* ${data.date} ${data.time}\n`
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `📦 *Détail des articles:*\n`
    for (const it of data.items) {
      msg += `▪ ${it.designation || it.code}\n   └ *${it.quantity}* × ${it.unitPrice.toFixed(2)} = *${it.total.toFixed(2)} DH*\n`
    }
    const exTotal = Number(data.exchangeTotal || 0)
    if ((data.exchangeItems && data.exchangeItems.length > 0) || exTotal > 0) {
      msg += `━━━━━━━━━━━━━━━━━━━━\n`
      msg += `♻️ *Change / Avaries déduits (-):*\n`
      for (const ex of data.exchangeItems || []) {
        msg += `▪ -${ex.designation || ex.code}\n   └ *-${ex.quantity}* × ${ex.unitPrice.toFixed(2)} = *-${ex.total.toFixed(2)} DH*${ex.reason ? ` (${ex.reason})` : ""}\n`
      }
    }
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    if (exTotal > 0) {
      const brut = Number(data.grossTotal ?? data.total + exTotal)
      msg += `🧾 *Total Brut:* ${brut.toFixed(2)} DH\n`
      msg += `♻️ *Change Déduit:* -${exTotal.toFixed(2)} DH\n`
      msg += `💰 *NET À PAYER:* *${data.total.toFixed(2)} DH*\n`
    } else {
      msg += `💰 *TOTAL TTC:* *${data.total.toFixed(2)} DH*\n`
    }
    if (data.discount > 0) {
      msg += `🏷️ *Remise:* ${data.discount.toFixed(2)} DH\n`
    }
    msg += `💳 *Paiement:* ${data.paymentMethod} (${data.paymentAmount.toFixed(2)} DH)\n`
    if (data.balanceDue > 0) {
      msg += `⚠️ *Reste à payer:* *${data.balanceDue.toFixed(2)} DH*\n`
    }
    if (data.signature || data.hasSignature) {
      msg += `✍️ *Émargement client:* Signé électroniquement ✓\n`
    }
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `Merci pour votre confiance ! 🌟\n`
    msg += `📞 Contact: 0536 60 00 45 / 0668 80 64 00`

    const url = getWhatsAppUrl(data.clientPhone, msg)
    window.open(url, "_blank")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" dir={isAr ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle className="text-center text-base font-bold">
            {isAr ? `وصل تسليم - ${data.invoiceNumber}` : `Bon de Livraison - ${data.invoiceNumber}`}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-auto rounded border border-zinc-300 bg-white p-3 font-mono text-[11px] leading-snug">
          <div className="text-center font-bold">{data.header || "Central Danone *Depositaire Rif *"}</div>
          <div className="mt-2">
            <div>{isAr ? `رقم : ${data.invoiceNumber}` : `N : ${data.invoiceNumber}`}</div>
          </div>
          <div className="mt-1">
            <div>
              {isAr
                ? `الزبون : ${data.clientName} الرمز:${data.clientCode}`
                : `Client : ${data.clientName} Code:${data.clientCode}`}
            </div>
          </div>
          <div className="my-2 border-t border-zinc-300" />

          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-zinc-300">
                <th className="pb-1 pr-1 text-left font-bold">{isAr ? "التسمية" : "Designation"}</th>
                <th className="pb-1 pr-1 text-center font-bold">{isAr ? "الكمية" : "QT"}</th>
                <th className="pb-1 text-right font-bold">{isAr ? "الثمن" : "*PU"}</th>
                <th className="pb-1 text-right font-bold">{isAr ? "المجموع" : "=Total"}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, index) => (
                <tr key={index}>
                  <td className="py-0.5 pr-1 text-left">
                    {item.code} {item.designation}
                  </td>
                  <td className="py-0.5 pr-1 text-center">{item.quantity}</td>
                  <td className="py-0.5 text-right">{formatAmount(item.unitPrice)}</td>
                  <td className="py-0.5 text-right">{formatAmount(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="my-2 border-t border-dotted border-zinc-400" />
          {(data.exchangeItems && data.exchangeItems.length > 0) || (data.exchangeTotal || 0) > 0 ? (
            <div className="my-1.5 text-[11px] text-rose-700">
              <div className="font-bold border-b border-rose-200 pb-0.5 mb-1">
                {isAr ? "التبديل / التوالف المخصومة (-):" : "Change / Avaries deduits (-):"}
              </div>
              {(data.exchangeItems || []).map((ex, i) => (
                <div key={i} className="flex justify-between gap-1">
                  <span className="truncate">{ex.code} {ex.designation}</span>
                  <span className="shrink-0 font-bold">-{ex.quantity} × {formatAmount(ex.unitPrice)} = -{formatAmount(ex.total)}</span>
                </div>
              ))}
              <div className="my-1.5 border-t border-dotted border-zinc-400" />
            </div>
          ) : null}
          <div className="text-center font-bold text-sm">
            ****************************************
          </div>
          {(data.exchangeTotal || 0) > 0 && (
            <>
              <div className="text-center font-bold text-xs text-zinc-600">
                {isAr ? "المجموع قبل التبديل :" : "Total Brut :"} {formatAmount(data.grossTotal ?? data.total + (data.exchangeTotal || 0))}
              </div>
              <div className="text-center font-bold text-xs text-rose-700">
                {isAr ? "قيمة التبديل المخصومة :" : "Change Deduit :"} -{formatAmount(data.exchangeTotal || 0)}
              </div>
            </>
          )}
          <div className="text-center font-bold text-sm">
            {(data.exchangeTotal || 0) > 0
              ? `${isAr ? "الصافي للأداء :" : "Net a Payer :"} ${formatAmount(data.total)}`
              : `${isAr ? "المجموع :" : "Total :"} ${formatAmount(data.total)}`}
          </div>
          <div className="text-center font-bold text-xs">
            {isAr ? "مجموع الوحدات :" : "Total articles :"} {data.totalArticles}
          </div>
          {data.discount > 0 && (
            <div className="text-center font-bold text-xs">
              {isAr ? "إجمالي التخفيض :" : "Total Remise :"} {formatAmount(data.discount)}
            </div>
          )}
          <div className="text-center font-bold text-xs">
            {data.paymentMethod} ({formatAmount(data.paymentAmount)})
          </div>
          {data.balanceDue > 0 && (
            <div className="text-center font-bold text-xs">
              {isAr ? "الباقي للأداء :" : "Reste a payer :"} {formatAmount(data.balanceDue)}
            </div>
          )}
          <div className="text-center font-bold text-sm">
            ****************************************
          </div>
          <div className="mt-1">
            {isAr ? "البائع :" : "Vendeur :"} {data.sellerCode}
          </div>
          <div>{data.date} {data.time}</div>
          {data.signature && (
            <div className="my-2 p-1.5 border border-dashed border-zinc-300 rounded text-center bg-zinc-50">
              <div className="text-[10px] text-zinc-500 font-bold mb-1">
                {isAr ? "[ توقيع ومصادقة الزبون ]" : "[ ÉMARGEMENT DU CLIENT ]"}
              </div>
              <img
                src={data.signature}
                alt="Signature Client"
                className="mx-auto max-h-12 border border-zinc-200 rounded bg-white p-0.5 object-contain"
              />
            </div>
          )}
          <div className="my-2 border-t border-zinc-300" />
          <div className="text-center text-[10px]">
            {data.footer || FALLBACK_FOOTER}
          </div>
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="flex-1 text-xs"
          >
            <X className="h-4 w-4" />
            {isAr ? "إغلاق" : "Fermer"}
          </Button>
          <Button
            type="button"
            onClick={handleWhatsAppShare}
            className="flex-1 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs shadow-2xs"
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" />
            WhatsApp
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleBluetoothPrint}
            disabled={bluetoothPrinting}
            className="flex-1 text-xs"
          >
            <Bluetooth className="h-4 w-4" />
            {bluetoothPrinting ? "..." : "BT"}
          </Button>
          <Button
            type="button"
            onClick={handleBrowserPrint}
            className="flex-1 bg-zinc-800 text-white hover:bg-zinc-900 text-xs"
          >
            <Printer className="h-4 w-4" />
            {isAr ? "طباعة" : "Imprimer"}
          </Button>
          <Button
            type="button"
            onClick={() => printInvoiceToPDF(data, isAr)}
            className="flex-1 bg-[#0059b3] hover:bg-[#0073e6] text-white font-bold text-xs shadow-2xs"
          >
            <FileText className="h-4 w-4" />
            {isAr ? "حفظ كـ PDF" : "Enregistrer PDF"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function escapeHtml(text: string): string {
  const div = document.createElement("div")
  div.textContent = text
  return div.innerHTML
}
