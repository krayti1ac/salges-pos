"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter";

interface PaymentFormProps {
  clientId: string;
  onPaymentRecorded: () => void;
}

export default function PaymentForm({ clientId, onPaymentRecorded }: PaymentFormProps) {
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setIsSubmitting(true);
    const numericAmount = Number.parseFloat(amount);

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: clientId,
          amount: numericAmount,
          description,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "فشل في تسجيل الدفعة");
        setIsSubmitting(false);
        return;
      }

      setSuccess(true);
      setAmount("");
      setDescription("");
      logFieldAuditEvent({
        actionType: "PAYMENT_RECORDED",
        sellerCode: "UNKNOWN",
        entityType: "payment",
        entityId: clientId,
        amount: Number.isFinite(numericAmount) ? numericAmount : null,
        summary: `Encaissement de ${numericAmount.toFixed(2)} DH`,
        metadata: {
          client_id: clientId,
          description,
          source: "client_payment_form",
        },
      });
      onPaymentRecorded();
      setTimeout(() => setSuccess(false), 3000);
    } catch {
      setError("حدث خطأ أثناء الاتصال بالخادم");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <label className="block text-sm font-medium text-foreground">
          مبلغ الدفعة (درهم)
        </label>
        <input
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          min="0"
          step="0.01"
          placeholder="0.00"
          className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-2 text-foreground focus:border-foreground focus:outline-none dark:border-zinc-700 dark:bg-zinc-800"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-foreground">
          وصف (اختياري)
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="وصف الدفعة..."
          className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-2 text-foreground focus:border-foreground focus:outline-none dark:border-zinc-700 dark:bg-zinc-800"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      {success && (
        <p className="text-sm text-green-600 dark:text-green-400">
          تم تسجيل الدفعة بنجاح
        </p>
      )}

      <Button
        type="submit"
        disabled={isSubmitting || !amount || parseFloat(amount) <= 0}
        className="w-full"
      >
        {isSubmitting ? "جاري التسجيل..." : "تسجيل الدفعة"}
      </Button>
    </form>
  );
}
