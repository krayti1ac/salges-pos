const LINE_WIDTH_58 = 32

function padToWidth(text: string, width: number, align: "left" | "right" | "center" = "left"): string {
  const clean = text.replace(/[\u0000-\u001F\u007F]/g, "").trim()
  const visibleLength = [...clean].reduce((count, char) => {
    const code = char.codePointAt(0) ?? 0
    if (code > 0x7f) return count + 2
    return count + 1
  }, 0)

  if (visibleLength >= width) {
    return clean.slice(0, width)
  }

  const spaces = width - visibleLength

  switch (align) {
    case "right":
      return " ".repeat(spaces) + clean
    case "center":
      const left = Math.floor(spaces / 2)
      const right = spaces - left
      return " ".repeat(left) + clean + " ".repeat(right)
    case "left":
    default:
      return clean + " ".repeat(spaces)
  }
}

function buildLine(
  left: string,
  right: string,
  width: number = LINE_WIDTH_58
): string {
  const separator = " "
  const maxLeft = Math.floor((width - separator.length) / 2)
  const maxRight = width - maxLeft - separator.length

  const truncatedLeft = left.length > maxLeft ? left.slice(0, maxLeft - 1) + "." : left
  const truncatedRight = right.length > maxRight ? right.slice(0, maxRight - 1) + "." : right

  return padToWidth(truncatedLeft, maxLeft) + separator + padToWidth(truncatedRight, maxRight)
}

function buildDivider(char: string = "-", width: number = LINE_WIDTH_58): string {
  return char.repeat(width)
}

function buildDottedDivider(width: number = LINE_WIDTH_58): string {
  return ".".repeat(width)
}

export interface ThermalReceiptItem {
  code: string
  designation: string
  quantity: number
  unitPrice: number
  total: number
}

export interface ThermalReceiptExchangeItem {
  code: string
  designation: string
  quantity: number
  unitPrice: number
  total: number
  reason?: string
}

export interface ThermalReceiptData {
  invoiceNumber: string
  header: string
  clientCode: string
  clientName: string
  clientPhone?: string | null
  items: ThermalReceiptItem[]
  exchangeItems?: ThermalReceiptExchangeItem[]
  grossTotal?: number
  exchangeTotal?: number
  totalArticles: number
  total: number
  discount: number
  paymentMethod: string
  paymentAmount: number
  balanceDue: number
  casiersDelivered?: number
  casiersReturned?: number
  casiersBalance?: number
  boxesDelivered?: number
  boxesReturned?: number
  boxesBalance?: number
  sellerCode: string
  sellerName: string
  date: string
  time: string
  footer: string
  signature?: string | null
  hasSignature?: boolean
}

export function generateEscPosCommands(data: ThermalReceiptData): Uint8Array {
  const encoder = new TextEncoder()
  const commands: number[] = []

  commands.push(0x1b, 0x40)

  commands.push(0x1b, 0x61, 0x01)
  commands.push(...encoder.encode(padToWidth(data.header, LINE_WIDTH_58, "center")), 0x0a)

  commands.push(0x1b, 0x61, 0x00)
  commands.push(...encoder.encode(`N : ${data.invoiceNumber}`), 0x0a)
  commands.push(
    ...encoder.encode(`Client : ${data.clientName}  Code:${data.clientCode}`),
    0x0a
  )
  commands.push(...encoder.encode(buildDivider("-")), 0x0a)

  commands.push(
    ...encoder.encode(
      buildLine("Designation", "QT *PU =Total", LINE_WIDTH_58)
    ),
    0x0a
  )
  commands.push(...encoder.encode(buildDivider(".")), 0x0a)

  for (const item of data.items) {
    const isFree = item.unitPrice === 0 || item.total === 0 || item.designation.includes("GRATUIT")
    const line1 = padToWidth(`${item.code} ${item.designation}`, LINE_WIDTH_58, "left")
    commands.push(...encoder.encode(line1), 0x0a)
    const line2 = isFree
      ? `${item.quantity} * 0.00 = 0.00 (GRATUIT)`
      : `${item.quantity} * ${item.unitPrice.toLocaleString("fr-FR")} = ${item.total.toLocaleString("fr-FR")}`
    commands.push(...encoder.encode(padToWidth(line2, LINE_WIDTH_58, "left")), 0x0a)
  }

  const exchangeTotalVal = Number(data.exchangeTotal || 0)
  if ((data.exchangeItems && data.exchangeItems.length > 0) || exchangeTotalVal > 0) {
    commands.push(...encoder.encode(buildDivider(".")), 0x0a)
    commands.push(...encoder.encode(padToWidth("--- CHANGE / AVARIES (-) ---", LINE_WIDTH_58, "left")), 0x0a)
    for (const ex of data.exchangeItems || []) {
      const exLine1 = padToWidth(`- ${ex.code} ${ex.designation}`, LINE_WIDTH_58, "left")
      commands.push(...encoder.encode(exLine1), 0x0a)
      const motifPart = ex.reason ? ` (${ex.reason.slice(0, 10)})` : ""
      const exLine2 = `-${ex.quantity} * ${ex.unitPrice.toLocaleString("fr-FR")} = -${ex.total.toLocaleString("fr-FR")}${motifPart}`
      commands.push(...encoder.encode(padToWidth(exLine2, LINE_WIDTH_58, "left")), 0x0a)
    }
  }

  commands.push(...encoder.encode(buildDivider(".")), 0x0a)
  commands.push(
    ...encoder.encode(`Total articles : ${data.totalArticles}`),
    0x0a
  )
  if (exchangeTotalVal > 0) {
    const brutVal = Number(data.grossTotal ?? data.total + exchangeTotalVal)
    commands.push(
      ...encoder.encode(padToWidth(`Total Brut : ${brutVal.toLocaleString("fr-FR")}`, LINE_WIDTH_58, "left")),
      0x0a
    )
    commands.push(
      ...encoder.encode(padToWidth(`Change deduit : -${exchangeTotalVal.toLocaleString("fr-FR")}`, LINE_WIDTH_58, "left")),
      0x0a
    )
    commands.push(
      ...encoder.encode(padToWidth(`Net a Payer : ${data.total.toLocaleString("fr-FR")}`, LINE_WIDTH_58, "left")),
      0x0a
    )
  } else {
    commands.push(
      ...encoder.encode(padToWidth(`Total : ${data.total.toLocaleString("fr-FR")}`, LINE_WIDTH_58, "left")),
      0x0a
    )
  }
  if (data.discount > 0) {
    commands.push(
      ...encoder.encode(`Total Remise : ${data.discount.toLocaleString("fr-FR")}`),
      0x0a
    )
  }
  commands.push(
    ...encoder.encode(`${data.paymentMethod} (${data.paymentAmount.toLocaleString("fr-FR")})`),
    0x0a
  )
  if (data.balanceDue > 0) {
    commands.push(
      ...encoder.encode(`Reste a payer : ${data.balanceDue.toLocaleString("fr-FR")}`),
      0x0a
    )
  }

  if (data.casiersDelivered !== undefined || data.casiersReturned !== undefined || data.casiersBalance !== undefined) {
    commands.push(...encoder.encode(buildDivider(".")), 0x0a)
    commands.push(...encoder.encode(padToWidth("EMBALLAGES & CASIERS :", LINE_WIDTH_58, "left")), 0x0a)
    commands.push(
      ...encoder.encode(
        buildLine(
          `Livres: ${data.casiersDelivered ?? 0}`,
          `Rendus: ${data.casiersReturned ?? 0}`,
          LINE_WIDTH_58
        )
      ),
      0x0a
    )
    if (data.casiersBalance !== undefined) {
      commands.push(
        ...encoder.encode(
          padToWidth(`Solde Casiers : ${data.casiersBalance}`, LINE_WIDTH_58, "left")
        ),
        0x0a
      )
    }
  }
  commands.push(...encoder.encode(buildDivider("-")), 0x0a)
  commands.push(
    ...encoder.encode(`Vendeur : ${data.sellerCode}`),
    0x0a
  )
  commands.push(
    ...encoder.encode(`${data.date} ${data.time}`),
    0x0a
  )
  if (data.signature || data.hasSignature) {
    commands.push(...encoder.encode(buildDivider("-")), 0x0a)
    commands.push(0x1b, 0x61, 0x01)
    commands.push(...encoder.encode("[ EMARGEMENT CLIENT : SIGNE ]"), 0x0a)
    commands.push(0x1b, 0x61, 0x00)
  }
  commands.push(...encoder.encode(buildDivider("-")), 0x0a)
  commands.push(0x1b, 0x61, 0x01)
  commands.push(...encoder.encode(data.footer), 0x0a)
  commands.push(0x1b, 0x61, 0x00)

  commands.push(0x1b, 0x69, 0x00)

  return new Uint8Array(commands)
}

export function generateReceiptText(data: ThermalReceiptData, lineWidth: number = LINE_WIDTH_58): string {
  const lines: string[] = []

  lines.push(padToWidth(data.header, lineWidth, "center"))
  lines.push("")
  lines.push(`N : ${data.invoiceNumber}`)
  lines.push(`Client : ${data.clientName}  Code:${data.clientCode}`)
  lines.push(buildDivider("-", lineWidth))
  lines.push(buildLine("Designation", "QT *PU =Total", lineWidth))
  lines.push(buildDottedDivider(lineWidth))

  for (const item of data.items) {
    const isFree = item.unitPrice === 0 || item.total === 0 || item.designation.includes("GRATUIT")
    lines.push(padToWidth(`${item.code} ${item.designation}`, lineWidth, "left"))
    const line2 = isFree
      ? `${item.quantity} * 0.00 = 0.00 (GRATUIT)`
      : `${item.quantity} * ${item.unitPrice.toLocaleString("fr-FR")} = ${item.total.toLocaleString("fr-FR")}`
    lines.push(padToWidth(line2, lineWidth, "left"))
  }

  const exchangeTotalVal = Number(data.exchangeTotal || 0)
  if ((data.exchangeItems && data.exchangeItems.length > 0) || exchangeTotalVal > 0) {
    lines.push(buildDottedDivider(lineWidth))
    lines.push(padToWidth("--- CHANGE / AVARIES (-) ---", lineWidth, "left"))
    for (const ex of data.exchangeItems || []) {
      lines.push(padToWidth(`- ${ex.code} ${ex.designation}`, lineWidth, "left"))
      const motifPart = ex.reason ? ` (${ex.reason.slice(0, 10)})` : ""
      lines.push(
        padToWidth(
          `-${ex.quantity} * ${ex.unitPrice.toLocaleString("fr-FR")} = -${ex.total.toLocaleString("fr-FR")}${motifPart}`,
          lineWidth,
          "left"
        )
      )
    }
  }

  lines.push(buildDottedDivider(lineWidth))
  lines.push(`Total articles : ${data.totalArticles}`)
  if (exchangeTotalVal > 0) {
    const brutVal = Number(data.grossTotal ?? data.total + exchangeTotalVal)
    lines.push(padToWidth(`Total Brut : ${brutVal.toLocaleString("fr-FR")}`, lineWidth, "left"))
    lines.push(padToWidth(`Change deduit : -${exchangeTotalVal.toLocaleString("fr-FR")}`, lineWidth, "left"))
    lines.push(padToWidth(`Net a Payer : ${data.total.toLocaleString("fr-FR")}`, lineWidth, "left"))
  } else {
    lines.push(padToWidth(`Total : ${data.total.toLocaleString("fr-FR")}`, lineWidth, "left"))
  }
  if (data.discount > 0) {
    lines.push(`Total Remise : ${data.discount.toLocaleString("fr-FR")}`)
  }
  lines.push(`${data.paymentMethod} (${data.paymentAmount.toLocaleString("fr-FR")})`)
  if (data.balanceDue > 0) {
    lines.push(`Reste a payer : ${data.balanceDue.toLocaleString("fr-FR")}`)
  }
  if (data.casiersDelivered !== undefined || data.casiersReturned !== undefined || data.casiersBalance !== undefined) {
    lines.push(buildDottedDivider(lineWidth))
    lines.push(padToWidth("EMBALLAGES & CASIERS :", lineWidth, "left"))
    lines.push(
      buildLine(
        `Livres: ${data.casiersDelivered ?? 0}`,
        `Rendus: ${data.casiersReturned ?? 0}`,
        lineWidth
      )
    )
    if (data.casiersBalance !== undefined) {
      lines.push(padToWidth(`Solde Casiers : ${data.casiersBalance}`, lineWidth, "left"))
    }
  }
  lines.push(buildDivider("-", lineWidth))
  lines.push(`Vendeur : ${data.sellerCode}`)
  lines.push(`${data.date} ${data.time}`)
  if (data.signature || data.hasSignature) {
    lines.push(buildDivider("-", lineWidth))
    lines.push(padToWidth("[ EMARGEMENT CLIENT : SIGNE ]", lineWidth, "center"))
  }
  lines.push(buildDivider("-", lineWidth))
  lines.push(padToWidth(data.footer, lineWidth, "center"))

  return lines.join("\n")
}

const COMMON_PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
]

export async function printViaWebBluetooth(data: ThermalReceiptData): Promise<void> {
  if (typeof navigator === "undefined" || !("bluetooth" in navigator)) {
    throw new Error("L'API Web Bluetooth n'est pas supportée sur cet appareil ou ce navigateur.")
  }

  const bluetooth = (navigator as any).bluetooth

  try {
    const device = await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: COMMON_PRINTER_SERVICES,
    })

    if (!device || !device.gatt) {
      throw new Error("Périphérique Bluetooth invalide ou annulé.")
    }

    const server = await device.gatt.connect()
    if (!server) {
      throw new Error("Échec de connexion à la passerelle Bluetooth (GATT).")
    }

    let targetChar: any = null
    for (const serviceUuid of COMMON_PRINTER_SERVICES) {
      try {
        const service = await server.getPrimaryService(serviceUuid)
        const characteristics = await service.getCharacteristics()
        for (const char of characteristics) {
          if (char.properties.write || char.properties.writeWithoutResponse) {
            targetChar = char
            break
          }
        }
        if (targetChar) break
      } catch {}
    }

    if (!targetChar) {
      throw new Error("Impossible de trouver le canal d'impression de l'imprimante thermique.")
    }

    const commands = generateEscPosCommands(data)

    // Send in chunks of 64 bytes to prevent buffer overflow on mobile thermal printers
    const CHUNK_SIZE = 64
    for (let offset = 0; offset < commands.length; offset += CHUNK_SIZE) {
      const chunk = commands.slice(offset, offset + CHUNK_SIZE)
      if (targetChar.properties.writeWithoutResponse && targetChar.writeValueWithoutResponse) {
        await targetChar.writeValueWithoutResponse(chunk)
      } else {
        await targetChar.writeValue(chunk)
      }
      // Small 15ms pause between packets for low-energy thermal buffer
      await new Promise((r) => setTimeout(r, 15))
    }
  } catch (error: any) {
    if (error?.name === "NotFoundError") {
      throw new Error("Aucun périphérique Bluetooth sélectionné.")
    }
    throw error
  }
}

export function openPrintWindow(data: ThermalReceiptData): void {
  const receiptText = generateReceiptText(data, LINE_WIDTH_58)
  const receiptHtml = receiptText
    .split("\n")
    .map((line) => `<div>${escapeHtml(line)}</div>`)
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
        <title>Ticket ${data.invoiceNumber}</title>
        <style>
          @page {
            size: 58mm auto;
            margin: 0;
          }
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            font-family: "Courier New", Courier, "JetBrains Mono", monospace;
            font-size: 11px;
            line-height: 1.3;
            color: #000;
            background: #fff;
            padding: 3mm;
            width: 58mm;
          }
          div {
            white-space: pre;
            overflow: hidden;
          }
          @media print {
            body {
              padding: 0;
            }
          }
        </style>
      </head>
      <body>
        ${receiptHtml}
        ${data.signature ? `<div style="text-align:center;margin-top:6px;"><div style="font-size:9px;color:#555;margin-bottom:2px;">[ EMARGEMENT CLIENT ]</div><img src="${data.signature}" style="max-height:48px;max-width:100%;margin:0 auto;display:block;" /></div>` : ""}
      </body>
    </html>
  `)
  printWindow.document.close()
  printWindow.focus()
  printWindow.print()
}

function escapeHtml(text: string): string {
  const div = document.createElement("div")
  div.textContent = text
  return div.innerHTML
}
