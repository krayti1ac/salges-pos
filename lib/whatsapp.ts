import type { Invoice } from "@/lib/types/sales"

/**
 * Normalizes a Moroccan telephone number to the international format required by WhatsApp (wa.me)
 * Example: '0661234567' -> '212661234567'
 * Example: '+212 6 61 23 45 67' -> '212661234567'
 */
export function formatMoroccanPhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null
  const cleaned = phone.replace(/[^\d+]/g, "").trim()
  if (!cleaned) return null

  // If already starts with +212 or 00212
  if (cleaned.startsWith("+212")) {
    return cleaned.slice(1)
  }
  if (cleaned.startsWith("00212")) {
    return cleaned.slice(2)
  }
  if (cleaned.startsWith("212") && cleaned.length >= 12) {
    return cleaned
  }

  // Local Moroccan mobile (06... or 07...) or fix (05...)
  if (/^0[567]\d{8}$/.test(cleaned)) {
    return `212${cleaned.slice(1)}`
  }

  // If 9 digits starting with 6 or 7
  if (/^[567]\d{8}$/.test(cleaned)) {
    return `212${cleaned}`
  }

  return cleaned.replace("+", "")
}

/**
 * Generates a formatted WhatsApp receipt message for a completed sale / BL
 */
export function buildInvoiceWhatsAppMessage(invoice: Invoice, isAr: boolean = false): string {
  const dateStr = new Date(invoice.created_at || Date.now()).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
  const timeStr = new Date(invoice.created_at || Date.now()).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })

  if (isAr) {
    let msg = `🥛 *سيلجيس — دانون المركزية (SALGES)* 🥛\n`
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `📄 *وصل تسليم رقم:* \`${invoice.invoice_number}\`\n`
    msg += `👤 *الزبون:* ${invoice.client.name} (#${invoice.client.code})\n`
    msg += `🚚 *البائع:* ${invoice.seller.full_name || invoice.seller.seller_code}\n`
    msg += `📅 *التاريخ:* ${dateStr} ${timeStr}\n`
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `📦 *تفاصيل المنتجات:*\n`

    for (const it of invoice.items) {
      const designation = it.product?.designation || it.product_id
      const qty = it.quantity
      const pu = it.unit_price.toFixed(2)
      const tot = it.total.toFixed(2)
      if (it.unit_price === 0 || it.discount === 100 || it.total === 0) {
        msg += `🎁 *[مجاني / GRATUIT]* ${designation}\n   └ *${qty}* وحدة = *0.00 DH (عرض دانون)*\n`
      } else {
        msg += `▪ ${designation}\n   └ *${qty}* × ${pu} = *${tot} DH*\n`
      }
    }

    const exchangeTotal = Number(invoice.exchange_total || 0)
    const exchangeItems = invoice.exchange_items || []
    if (exchangeItems.length > 0 || exchangeTotal > 0) {
      msg += `━━━━━━━━━━━━━━━━━━━━\n`
      msg += `♻️ *التبديل المخصوم من الفاتورة (Change):*\n`
      for (const ex of exchangeItems) {
        msg += `▪ -${ex.designation || ex.code}\n   └ *-${ex.quantity}* × ${ex.unit_price.toFixed(2)} = *-${ex.total.toFixed(2)} DH* (${ex.reason})\n`
      }
    }

    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    if (exchangeTotal > 0) {
      const brut = Number(invoice.gross_total ?? invoice.total + exchangeTotal)
      msg += `🧾 *المجموع قبل التبديل:* ${brut.toFixed(2)} DH\n`
      msg += `♻️ *قيمة التبديل المخصومة:* -${exchangeTotal.toFixed(2)} DH\n`
      msg += `💰 *الصافي للأداء (Net à Payer):* *${invoice.total.toFixed(2)} DH*\n`
    } else {
      msg += `💰 *المجموع الإجمالي:* *${invoice.total.toFixed(2)} DH*\n`
    }
    if (invoice.discount > 0) {
      msg += `🏷️ *الخصم:* ${invoice.discount.toFixed(2)} DH\n`
    }
    msg += `💳 *طريقة الدفع:* ${
      invoice.payment_method === "ESPECE"
        ? "نقداً (Espèce)"
        : invoice.payment_method === "CREDIT"
        ? "دين آجل (Crédit)"
        : "شيك / كمبيالة"
    }\n`
    msg += `💵 *المبلغ المسدد:* ${invoice.reg_amount.toFixed(2)} DH\n`
    if (invoice.balance_due > 0) {
      msg += `⚠️ *الباقي بذمة الزبون:* *${invoice.balance_due.toFixed(2)} DH*\n`
    }

    if (invoice.casiers_delivered !== undefined || invoice.casiers_returned !== undefined || invoice.casiers_balance_after !== undefined) {
      msg += `📦 *حركة الصناديق (Casiers):*\n`
      msg += `   └ مسلّمة: *${invoice.casiers_delivered ?? 0}* | مسترجعة فارغة: *${invoice.casiers_returned ?? 0}*`
      if (invoice.casiers_balance_after !== undefined) {
        msg += ` | رصيد الصناديق: *${invoice.casiers_balance_after} صندوق*\n`
      } else {
        msg += `\n`
      }
    }

    if (invoice.signature) {
      msg += `✍️ *التوقيع الإلكتروني:* تم التوقيع والاستلام ✓\n`
    }

    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `شكراً لتعاملكم مع مستودع ريف دانون! 🌟\n`
    msg += `📞 للاستفسار: 0536600045 / 0668806400`
    return msg
  }

  // French format
  let msg = `🥛 *CENTRALE DANONE — SALGES* 🥛\n`
  msg += `━━━━━━━━━━━━━━━━━━━━\n`
  msg += `📄 *Bon de Livraison N°:* \`${invoice.invoice_number}\`\n`
  msg += `👤 *Client:* ${invoice.client.name} (#${invoice.client.code})\n`
  msg += `🚚 *Vendeur:* ${invoice.seller.full_name || invoice.seller.seller_code}\n`
  msg += `📅 *Date:* ${dateStr} ${timeStr}\n`
  msg += `━━━━━━━━━━━━━━━━━━━━\n`
  msg += `📦 *Détail des articles:*\n`

  for (const it of invoice.items) {
    const designation = it.product?.designation || it.product_id
    const qty = it.quantity
    const pu = it.unit_price.toFixed(2)
    const tot = it.total.toFixed(2)
    if (it.unit_price === 0 || it.discount === 100 || it.total === 0) {
      msg += `🎁 *[GRATUIT / PROMO]* ${designation}\n   └ *${qty}* unité(s) = *0,00 DH (Offre Danone)*\n`
    } else {
      msg += `▪ ${designation}\n   └ *${qty}* × ${pu} = *${tot} DH*\n`
    }
  }

  const exchangeTotalFr = Number(invoice.exchange_total || 0)
  const exchangeItemsFr = invoice.exchange_items || []
  if (exchangeItemsFr.length > 0 || exchangeTotalFr > 0) {
    msg += `━━━━━━━━━━━━━━━━━━━━\n`
    msg += `♻️ *Change / Avaries déduits (-):*\n`
    for (const ex of exchangeItemsFr) {
      msg += `▪ -${ex.designation || ex.code}\n   └ *-${ex.quantity}* × ${ex.unit_price.toFixed(2)} = *-${ex.total.toFixed(2)} DH* (${ex.reason})\n`
    }
  }

  msg += `━━━━━━━━━━━━━━━━━━━━\n`
  if (exchangeTotalFr > 0) {
    const brut = Number(invoice.gross_total ?? invoice.total + exchangeTotalFr)
    msg += `🧾 *Total Brut:* ${brut.toFixed(2)} DH\n`
    msg += `♻️ *Change Déduit:* -${exchangeTotalFr.toFixed(2)} DH\n`
    msg += `💰 *NET À PAYER:* *${invoice.total.toFixed(2)} DH*\n`
  } else {
    msg += `💰 *TOTAL TTC:* *${invoice.total.toFixed(2)} DH*\n`
  }
  if (invoice.discount > 0) {
    msg += `🏷️ *Remise:* ${invoice.discount.toFixed(2)} DH\n`
  }
  msg += `💳 *Paiement:* ${invoice.payment_method}\n`
  msg += `💵 *Montant Versé:* ${invoice.reg_amount.toFixed(2)} DH\n`
  if (invoice.balance_due > 0) {
    msg += `⚠️ *Reste à payer:* *${invoice.balance_due.toFixed(2)} DH*\n`
  }

  if (invoice.casiers_delivered !== undefined || invoice.casiers_returned !== undefined || invoice.casiers_balance_after !== undefined) {
    msg += `📦 *Emballages & Casiers:*\n`
    msg += `   └ Livrés: *${invoice.casiers_delivered ?? 0}* | Rendus: *${invoice.casiers_returned ?? 0}*`
    if (invoice.casiers_balance_after !== undefined) {
      msg += ` | Solde Casiers: *${invoice.casiers_balance_after}*\n`
    } else {
      msg += `\n`
    }
  }

  if (invoice.signature) {
    msg += `✍️ *Émargement client:* Signé électroniquement ✓\n`
  }

  msg += `━━━━━━━━━━━━━━━━━━━━\n`
  msg += `Merci pour votre confiance ! 🌟\n`
  msg += `📞 Contact: 0536 60 00 45 / 0668 80 64 00`
  return msg
}

/**
 * Generates a WhatsApp statement / balance reminder for a customer
 */
export function buildClientBalanceWhatsAppMessage(
  client: { name: string; code: string; balance: number },
  sellerName?: string,
  isAr: boolean = false
): string {
  const dateStr = new Date().toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })

  if (isAr) {
    let msg = `🥛 *تذكير بالرصيد والوضعية المالية — SALGES* 🥛\n\n`
    msg += `السيد(ة) المحترم(ة): *${client.name}* (رمز: #${client.code})\n`
    msg += `تحية طيبة وبعد،\n\n`
    msg += `نعلمكم بأن وضعية حسابكم بتاريخ *${dateStr}* هي كالتالي:\n`
    msg += `💰 *الرصيد المتبقي (Solde):* *${client.balance.toFixed(2)} DH*\n\n`
    if (sellerName) {
      msg += `🚚 مندوب التوزيع المسؤول: ${sellerName}\n`
    }
    msg += `نشكركم جزيلاً على وفائكم وتعاونكم المستمر معنا. 🌟\n`
    msg += `📞 لإيداع الدفعات أو الاستفسار: 0536600045 / 0668806400`
    return msg
  }

  let msg = `🥛 *Relevé de Solde — SALGES Danone* 🥛\n\n`
  msg += `Bonjour *${client.name}* (Code: #${client.code}),\n\n`
  msg += `Voici l'état de votre compte au *${dateStr}* :\n`
  msg += `💰 *Solde restant à régler:* *${client.balance.toFixed(2)} DH*\n\n`
  if (sellerName) {
    msg += `🚚 Vendeur référent: ${sellerName}\n`
  }
  msg += `Nous vous remercions pour votre précieuse collaboration. 🌟\n`
  msg += `📞 Contact: 0536 60 00 45 / 0668 80 64 00`
  return msg
}

/**
 * Creates the direct wa.me URL
 */
export function getWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalizedPhone = formatMoroccanPhoneNumber(phone)
  const encodedText = encodeURIComponent(message)
  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`
  }
  return `https://wa.me/?text=${encodedText}`
}

