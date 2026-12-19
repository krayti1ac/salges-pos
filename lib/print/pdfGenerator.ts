import type { ThermalReceiptData } from "./thermalPrinter"
import { formatAmount } from "@/lib/utils"

/**
 * Generates an A4-format invoice HTML string optimized for browser "Print to PDF".
 * Returns a full HTML document string ready to be opened in a new window and printed.
 */
export function generateInvoicePDFHtml(data: ThermalReceiptData, isAr: boolean = false): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c))

  const itemsHtml = data.items.map((it) => `
    <tr>
      <td class="item-code">${esc(it.code || '')}</td>
      <td class="item-designation">${esc(it.designation || '')}</td>
      <td class="item-qty">${it.quantity}</td>
      <td class="item-pu">${formatAmount(it.unitPrice)}</td>
      <td class="item-total">${formatAmount(it.total)}</td>
    </tr>
  `).join('')

  const exchangeHtml = (data.exchangeItems && data.exchangeItems.length > 0) ? `
    <table class="exchange-table" style="width:100%;border-collapse:collapse;margin:8px 0;font-size:10px;">
      <thead><tr style="border-bottom:1px solid #ccc;"><th style="text-align:left;padding:3px;">${isAr ? 'الرقم' : 'Code'}</th><th style="text-align:left;padding:3px;">${isAr ? 'التسمية' : 'Désignation'}</th><th style="text-align:right;padding:3px;">${isAr ? 'الكمية' : 'Qté'}</th><th style="text-align:right;padding:3px;">PU</th><th style="text-align:right;padding:3px;">Total</th></tr></thead>
      <tbody>
        ${data.exchangeItems.map((ex) => `
          <tr>
            <td style="padding:2px 3px;border-bottom:1px solid #eee;">${esc(ex.code || '')}</td>
            <td style="padding:2px 3px;border-bottom:1px solid #eee;">${esc(ex.designation || '')}</td>
            <td style="padding:2px 3px;border-bottom:1px solid #eee;text-align:right;">${ex.quantity}</td>
            <td style="padding:2px 3px;border-bottom:1px solid #eee;text-align:right;">${formatAmount(ex.unitPrice)}</td>
            <td style="padding:2px 3px;border-bottom:1px solid #eee;text-align:right;">-${formatAmount(ex.total)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : ''

  const lang = isAr ? 'ar' : 'fr'
  const dir = isAr ? 'rtl' : 'ltr'

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8" />
<title>${isAr ? 'فاتورة' : 'Facture'} - ${data.invoiceNumber}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; font-size: 11px; color: #111; line-height: 1.4; }
  .invoice-header { text-align: center; border-bottom: 2px solid #0059b3; padding-bottom: 10px; margin-bottom: 20px; }
  .invoice-header h1 { margin: 0; font-size: 18px; color: #0059b3; text-transform: uppercase; }
  .invoice-header .subtitle { font-size: 11px; color: #666; margin-top: 4px; }
  .invoice-meta { display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 10px; }
  .invoice-meta div { margin-bottom: 3px; }
  .invoice-meta .label { font-weight: bold; color: #555; }
  table.invoice-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
  table.invoice-table th { background: #f0f4f8; border: 1px solid #ccc; padding: 5px; text-align: left; font-size: 9px; text-transform: uppercase; color: #555; }
  table.invoice-table th.text-right { text-align: right; }
  table.invoice-table td { border: 1px solid #ddd; padding: 5px; vertical-align: top; }
  table.invoice-table td.text-right { text-align: right; }
  table.invoice-table tr.total-row { font-weight: bold; background: #f8f9fa; border-top: 2px solid #0059b3; }
  .summary { margin-top: 20px; font-size: 10px; }
  .summary-row { display: flex; justify-content: space-between; margin: 3px 0; }
  .summary-row.total { font-weight: bold; border-top: 1px solid #000; padding-top: 5px; margin-top: 8px; font-size: 12px; color: #0059b3; }
  .footer { margin-top: 30px; border-top: 1px solid #ccc; padding-top: 10px; font-size: 9px; color: #777; text-align: center; }
  .no-print { display: none; }
  @media print { .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
  <div class="invoice-header">
    <h1>${isAr ? 'سيلجيس - فاتورة مبيعات' : 'SALGES - Facture de Vente'}</h1>
    <div class="subtitle">Central Danone • Nador, Maroc • Tél: 0536 60 00 45 / 0668 80 64 00</div>
  </div>

  <div class="invoice-meta">
    <div>
      <span class="label">${isAr ? 'رقم الفاتورة :' : 'N° Facture :'}</span> ${data.invoiceNumber}<br />
      <span class="label">${isAr ? 'التاريخ :' : 'Date :'}</span> ${data.date} ${data.time}<br />
      <span class="label">${isAr ? 'البائع :' : 'Vendeur :'}</span> ${data.sellerName || data.sellerCode}
    </div>
    <div>
      <span class="label">${isAr ? 'الزبون :' : 'Client :'}</span> ${data.clientName} (#${data.clientCode})<br />
      ${data.clientPhone ? `<span class="label">${isAr ? 'الهاتف :' : 'Téléphone :'}</span> ${data.clientPhone}<br />` : ''}
      <span class="label">${isAr ? 'طريقة الدفع :' : 'Paiement :'}</span> ${data.paymentMethod}
    </div>
  </div>

  <table class="invoice-table">
    <thead>
      <tr>
        <th>${isAr ? 'الرقم' : 'Code'}</th>
        <th>${isAr ? 'المنتج' : 'Désignation'}</th>
        <th class="text-right">${isAr ? 'الكمية' : 'Qté'}</th>
        <th class="text-right">P.U.</th>
        <th class="text-right">Total</th>
      </tr>
    </thead>
    <tbody>
      ${itemsHtml}
    </tbody>
  </table>

  ${exchangeHtml}

  <div class="summary">
    ${data.discount > 0 ? `<div class="summary-row"><span>${isAr ? 'الخصم :' : 'Remise :'}</span><span>- ${formatAmount(data.discount)} DH</span></div>` : ''}
    <div class="summary-row total">
      <span>${isAr ? 'المجموع الإجمالي :' : 'TOTAL TTC :'}</span>
      <span>${formatAmount(data.total)} DH</span>
    </div>
    ${data.balanceDue > 0 ? `<div class="summary-row"><span style="color:#d32f2f;">${isAr ? 'باقي بذمة الزبون :' : 'Reste à payer :'}</span><span style="color:#d32f2f; font-weight:bold;">${formatAmount(data.balanceDue)} DH</span></div>` : ''}
    <div class="summary-row">
      <span>${isAr ? 'مبلغ الدفع :' : 'Montant payé :'}</span>
      <span>${formatAmount(data.paymentAmount)} DH</span>
    </div>
  </div>

  ${data.signature ? `
    <div style="margin-top:25px;border-top:1px solid #000;padding-top:8px;font-size:10px;text-align:center;">
      ${isAr ? 'توقيع الزبون وموافقته ✓' : 'Émargement et approbation du client ✓'}
    </div>
  ` : ''}

  <div class="footer">
    ${data.footer || 'Quartier Olad Mimoun rue 8 n24 Nador / Tel : 0536 60 00 45 / 0668 80 64 00'}
    <br />
    ${isAr ? 'شكراً لتعاملكم مع سيلجيس دانون!' : 'Merci pour votre confiance chez SALGES Danone !'}
  </div>
</body>
</html>`
}

/**
 * Opens a new window with the invoice PDF HTML and triggers the browser print dialog.
 * Users can select "Save as PDF" as the destination.
 */
export function printInvoiceToPDF(data: ThermalReceiptData, isAr: boolean = false): void {
  const html = generateInvoicePDFHtml(data, isAr)
  const printWindow = window.open('', '_blank', 'width=900,height=1100')
  if (!printWindow) {
    // Fallback: direct window.print on current page
    window.print()
    return
  }
  printWindow.document.write(html)
  printWindow.document.close()
  printWindow.focus()
  // Small delay to ensure rendering before print
  setTimeout(() => {
    printWindow.print()
  }, 250)
}
