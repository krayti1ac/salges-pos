import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { ClientDetailData } from "@/types";
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireSellerSessionApi();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const supabase = await createClient();

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("*")
    .eq("id", id)
    .single();

  if (clientError || !client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const { data: sales } = await supabase
    .from("sales")
    .select("*")
    .eq("client_id", id)
    .order("created_at", { ascending: false });

  const { data: payments } = await supabase
    .from("payments")
    .select("*")
    .eq("client_id", id)
    .order("date", { ascending: false });

  const totalInvoices = sales?.reduce((sum, inv) => sum + Number(inv.total), 0) || 0;
  const totalPayments = payments?.reduce((sum, pay) => sum + Number(pay.amount), 0) || 0;
  const balance = totalInvoices - totalPayments;

  const result: ClientDetailData = {
    client: {
      ...client,
      balance: Number(client.balance) || 0,
    },
    invoices: (sales || []).map((sale) => ({
      ...sale,
      total: Number(sale.total),
    })),
    payments: (payments || []).map((payment) => ({
      ...payment,
      amount: Number(payment.amount),
    })),
    balance,
    financialMovements: [],
  };

  return NextResponse.json(result);
}
