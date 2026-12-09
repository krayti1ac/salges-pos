"use client";

import React from "react";
import { Printer } from "lucide-react";
import { formatAmount, formatPhone } from "@/lib/utils";

export interface ClientForPrint {
  id: string;
  name: string;
  phone: string | null;
  sector: string | null;
  address: string | null;
  ice: string | null;
}

export interface InvoiceForPrint {
  invoice_number: string;
  date: string;
  total: number;
}

export interface PaymentForPrint {
  date: string;
  amount: number;
}

export interface AccountStatementData {
  client: ClientForPrint;
  invoices: InvoiceForPrint[];
  payments: PaymentForPrint[];
  balance: number;
  generatedAt: string;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function printStatement() {
  const content = document.getElementById("statement-print-area");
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
        <title>كشف الحساب</title>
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
            font-family: 'Courier New', Courier, monospace;
            font-size: 12px;
            line-height: 1.4;
            color: #000;
            background: #fff;
            padding: 4mm;
            width: 80mm;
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

interface AccountStatementPrintProps {
  data: AccountStatementData;
}

export default function AccountStatementPrint({ data }: AccountStatementPrintProps) {
  return (
    <>
      <div className="flex justify-end mb-4">
        <button
          onClick={printStatement}
          className="rounded bg-black px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 inline-flex items-center gap-1.5"
        >
          <Printer className="h-4 w-4 shrink-0" />
          <span>طباعة كشف الحساب</span>
        </button>
      </div>

      <div
        id="statement-print-area"
        className="mx-auto max-w-[320px] rounded border border-zinc-200 bg-white p-4 font-mono text-xs leading-relaxed"
      >
        <div className="receipt">
          <div className="center bold">
            <div>Central Danone</div>
            <div>*Depositaire Rif *</div>
          </div>

          <div className="mt-3">
            <div className="bold">كشف الحساب</div>
          </div>

          <hr className="divider-solid mt-3" />

          <div className="mt-2">
            <div>
              <span className="bold">العميل:</span> {data.client.name}
            </div>
            {data.client.phone && (
              <div>
                <span className="bold">الهاتف:</span> {formatPhone(data.client.phone)}
              </div>
            )}
            {data.client.ice && (
              <div>
                <span className="bold">ICE:</span> {data.client.ice}
              </div>
            )}
          </div>

          <hr className="divider-solid mt-3" />

          <div className="mt-2 bold">
            <div>الرصيد الحالي: {formatAmount(data.balance)} درهم</div>
          </div>

          <hr className="divider-dots mt-2" />

          <div className="mt-2 bold">
            <div>الفواتير</div>
          </div>

          <table className="mt-2">
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th className="text-center">التاريخ</th>
                <th className="text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.length === 0 ? (
                <tr>
                  <td colSpan={3} className="text-center">لا توجد فواتير</td>
                </tr>
              ) : (
                data.invoices.map((inv, index) => (
                  <tr key={index}>
                    <td>{inv.invoice_number}</td>
                    <td className="text-center">{formatDate(inv.date)}</td>
                    <td className="text-left">{formatAmount(inv.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <hr className="divider-dots mt-2" />

          <div className="mt-2 bold">
            <div>المدفوعات</div>
          </div>

          <table className="mt-2">
            <thead>
              <tr>
                <th className="text-center">التاريخ</th>
                <th className="text-left">المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.length === 0 ? (
                <tr>
                  <td colSpan={2} className="text-center">لا توجد مدفوعات</td>
                </tr>
              ) : (
                data.payments.map((pay, index) => (
                  <tr key={index}>
                    <td className="text-center">{formatDate(pay.date)}</td>
                    <td className="text-left">{formatAmount(pay.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <hr className="divider-solid mt-3" />

          <div className="mt-2 center">
            <div>تم إنشاء الكشف في: {formatDate(data.generatedAt)}</div>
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
          #statement-print-area {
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