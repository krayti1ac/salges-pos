import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session";
import { posSyncPaymentToSupabase } from "@/lib/supabase/pos-sync";
import {
  appendSharedPosOperation,
  applySharedPosSaleSettlement,
} from "@/lib/shared-truck-store";

export async function POST(request: Request) {
  const auth = await requireSellerSessionApi();
  if ("response" in auth) return auth.response;
  const supabase = await createClient();
  const body = await request.json();

  const {
    client_id,
    amount,
    description,
    client_code,
    client_name,
    payment_method,
    check_number,
    sale_id,
    invoice_number,
  } = body;
  const numericAmount = Number(amount);

  if (!client_id || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return NextResponse.json(
      { error: "client_id and valid amount are required" },
      { status: 400 }
    );
  }

  const updateSettledSale = async () => {
    const saleIdStr = typeof sale_id === "string" ? sale_id.trim() : "";
    const invNumStr = typeof invoice_number === "string" ? invoice_number.trim() : "";
    if (!saleIdStr && !invNumStr) return;

    const isSaleUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      saleIdStr
    );
    try {
      let existingSale: { id: string; total: number | null; reg_amount: number | null } | null = null;
      if (isSaleUuid) {
        const res = await supabase
          .from("sales")
          .select("id, total, reg_amount")
          .eq("id", saleIdStr)
          .maybeSingle();
        existingSale = res.data;
      } else if (invNumStr) {
        const res = await supabase
          .from("sales")
          .select("id, total, reg_amount")
          .eq("invoice_number", invNumStr)
          .maybeSingle();
        existingSale = res.data;
      }

      if (existingSale) {
        const total = Math.max(0, Number(existingSale.total) || 0);
        const currentReg = Math.max(0, Number(existingSale.reg_amount) || 0);
        const nextReg = Math.min(total, Math.round((currentReg + numericAmount) * 100) / 100);
        await supabase
          .from("sales")
          .update({ reg_amount: nextReg })
          .eq("id", existingSale.id);
      }
    } catch {
      // Best-effort Supabase sale update; local shared store still updated below.
    }

    await applySharedPosSaleSettlement({
      saleId: saleIdStr || null,
      invoiceNumber: invNumStr || null,
      paidAmount: numericAmount,
    }).catch(() => {});
  };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(client_id));
  let client: { balance: number | null; code?: string | null; name?: string | null } | null = null;
  let clientError: unknown = null;

  if (isUuid) {
    const res = await supabase
      .from("clients")
      .select("balance, code, name")
      .eq("id", client_id)
      .maybeSingle();
    client = res.data;
    clientError = res.error;
  }

  if (clientError || !client) {
    // Support non-UUID ext_id / POS client references via pos_sync_payment RPC + shared operations loop
    const receiptNumber = `REG-${Date.now()}`;
    const syncedId = await posSyncPaymentToSupabase({
      receipt_number: receiptNumber,
      client_id: String(client_id),
      client_code: client_code || String(client_id),
      client_name: client_name || null,
      seller_code: auth.session.seller.seller_code || null,
      amount: numericAmount,
      payment_method: payment_method || "cash",
      check_number: check_number || null,
      description: description || null,
    });

    await appendSharedPosOperation({
      id: receiptNumber,
      opType: "QUITTANCE",
      sellerCode: auth.session.seller.seller_code || "",
      sellerId: auth.session.seller.id || "",
      sellerName: auth.session.seller.full_name || "",
      clientCode: client_code || String(client_id),
      clientName: client_name || String(client_id),
      label: description || `Encaissement client ${client_name || client_id}`,
      amount: numericAmount,
      date: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
      status: "approved",
      payload: {
        clientId: String(client_id),
        clientCode: client_code || String(client_id),
        clientName: client_name || "",
        amount: numericAmount,
        paymentMethod: payment_method || "cash",
        checkNumber: check_number || null,
        supabasePaymentId: syncedId,
      },
    }).catch(() => {});

    if (!syncedId) {
      return NextResponse.json(
        { error: "Client not found" },
        { status: 404 }
      );
    }

    await updateSettledSale();

    return NextResponse.json(
      { success: true, payment: { id: syncedId, client_id, amount: numericAmount, description: description || null }, syncedViaRpc: true },
      { status: 201 }
    );
  }

  const receiptNumber = `REG-${Date.now()}`;
  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      client_id,
      seller_code: auth.session.seller.seller_code || null,
      client_code: client.code || client_code || null,
      amount: numericAmount,
      payment_method: payment_method || "cash",
      check_number: check_number || null,
      description: description || null,
      external_id: receiptNumber,
    })
    .select("*")
    .single();

  if (paymentError || !payment) {
    return NextResponse.json(
      { error: paymentError?.message || "Failed to record payment" },
      { status: 500 }
    );
  }

  const currentBalance = Number(client.balance) || 0;
  const newBalance = currentBalance - numericAmount;

  const { error: updateError } = await supabase
    .from("clients")
    .update({ balance: newBalance })
    .eq("id", client_id);

  if (updateError) {
    await supabase.from("payments").delete().eq("id", payment.id);
    return NextResponse.json(
      { error: updateError.message || "Failed to update client balance" },
      { status: 500 }
    );
  }

  const { error: movementError } = await supabase
    .from("financial_movements")
    .insert({
      type: "payment",
      amount: numericAmount,
      seller_code: auth.session.seller.seller_code || null,
      description: description || `تسديد من الزبون`,
      reference_id: payment.id,
      reference_type: "payment",
      external_id: `FIN-${receiptNumber}`,
    });

  if (movementError) {
    await supabase.from("clients").update({ balance: currentBalance }).eq("id", client_id);
    await supabase.from("payments").delete().eq("id", payment.id);
    return NextResponse.json(
      { error: movementError.message || "Failed to record financial movement" },
      { status: 500 }
    );
  }

  await appendSharedPosOperation({
    id: `REG-${payment.id}`,
    opType: "QUITTANCE",
    sellerCode: auth.session.seller.seller_code || "",
    sellerId: auth.session.seller.id || "",
    sellerName: auth.session.seller.full_name || "",
    clientCode: client.code || String(client_id),
    clientName: client.name || "",
    label: description || `Encaissement client ${client.name || client_id}`,
    amount: numericAmount,
    date: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString(),
    status: "approved",
    payload: {
      clientId: String(client_id),
      clientCode: client.code || String(client_id),
      clientName: client.name || "",
      amount: numericAmount,
      previousBalance: currentBalance,
      newBalance,
      paymentMethod: payment_method || "cash",
      checkNumber: check_number || null,
      supabasePaymentId: payment.id,
    },
  }).catch(() => {});

  await updateSettledSale();

  return NextResponse.json(
    { success: true, payment, newBalance },
    { status: 201 }
  );
}
