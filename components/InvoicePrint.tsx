"use client";

import React from "react";
import { Printer } from "lucide-react";
import { formatAmount } from "@/lib/utils";

export interface InvoiceItem {
  designation: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface InvoiceData {
  invoiceNumber: string | number;
  clientName: string;
  clientCode: string | number;
  items: InvoiceItem[];
  total: number;
  paymentMethod: string;
  paymentAmount: number;
  sellerId: string | number;
  date: string;
  time: string;
}

function printReceipt() {
  const content = document.getElementById("invoice-print-area");
  if (!content) return;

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
          @page {
            size: 80mm auto;
            margin: 0;
          }
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            font-family: "Courier New", Courier, "JetBrains Mono", monospace;
            font-size: 12px;
            line-height: 1.4;
            color: #000;
            background: #fff;
            padding: 4mm;
            width: 80mm;
          }
          .receipt {
            width: 100%;
          }
          .center {
            text-align: center;
          }
          .right {
            text-align: right;
          }
          .left {
            text-align: left;
          }
          .bold {
            font-weight: bold;
          }
          .divider {
            border: none;
            border-top: 1px dashed #000;
            margin: 4px 0;
          }
          .divider-solid {
            border: none;
            border-top: 1px solid #000;
            margin: 4px 0;
          }
          .divider-dots {
            border: none;
            border-top: 1px dotted #000;
            margin: 4px 0;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin: 4px 0;
          }
          th, td {
            text-align: right;
            padding: 2px 0;
            vertical-align: top;
          }
          .footer {
            margin-top: 8px;
            font-size: 11px;
          }
          @media print {
            body {
              padding: 0;
            }
          }
        </style>
      </head>
      <body>
        ${content.innerHTML}
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

interface InvoicePrintProps {
  data: InvoiceData;
}

export default function InvoicePrint({ data }: InvoicePrintProps) {
  return (
    <>
      <div className="flex justify-end mb-4">
        <button
          onClick={printReceipt}
          className="btn-pda px-4 py-2 text-sm font-medium inline-flex items-center gap-1.5"
        >
          <Printer className="h-4 w-4 shrink-0" />
          <span>طباعة</span>
        </button>
      </div>

      <div
        id="invoice-print-area"
        className="mx-auto max-w-[320px] rounded border border-zinc-200 bg-white p-4 font-pda text-xs leading-relaxed"
      >
        <div className="receipt">
          <div className="center bold">
            <div>Central Danone</div>
            <div>*Depositaire Rif *</div>
          </div>

          <div className="mt-3">
            <div>
              <span className="bold">N :</span> {data.invoiceNumber}
            </div>
          </div>

          <div className="mt-2">
            <div>
              <span className="bold">Client :</span> {data.clientName}{" "}
              <span className="bold">Code:</span> {data.clientCode}
            </div>
          </div>

          <hr className="divider-solid mt-3" />

          <table className="invoice-table mt-2">
            <thead>
              <tr>
                <th>Désignation</th>
                <th className="text-center">QT</th>
                <th className="text-center">*PU</th>
                <th className="text-left">=Total</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, index) => (
                <tr key={index}>
                  <td>{item.designation}</td>
                  <td className="text-center">{item.quantity}</td>
                  <td className="text-center">{formatAmount(item.unitPrice)}</td>
                  <td className="text-left">{formatAmount(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <hr className="divider-dots mt-2" />

          <div className="mt-2 bold">
            <div>Total : {formatAmount(data.total)}</div>
          </div>

          <div className="mt-2">
            <div>
              {data.paymentMethod} ({formatAmount(data.paymentAmount)})
            </div>
          </div>

          <div className="mt-2">
            <div>
              <span className="bold">Vendeur :</span> {data.sellerId}
            </div>
          </div>

          <div className="mt-2">
            <div>
              {data.date} {data.time}
            </div>
          </div>

          <hr className="divider-solid mt-3" />

          <div className="footer center">
            <div>Quartier olad mimoun rue 8 n24 nador</div>
            <div>
              Tel : 0536 60 00 45 / 0668 80 64 00
            </div>
          </div>
        </div>
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }
          #invoice-print-area {
            border: none !important;
            box-shadow: none !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </>
  );
}