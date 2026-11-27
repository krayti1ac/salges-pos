import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session";

export async function POST(request: Request) {
  const auth = await requireSellerSessionApi();
  if ("response" in auth) return auth.response;
  const supabase = await createClient();
  const body = await request.json();

  const { client_id, amount, description } = body;
  const numericAmount = Number(amount);

  if (!client_id || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return NextResponse.json(
      { error: "client_id and valid amount are required" },
      { status: 400 }
    );
  }

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("balance")
    .eq("id", client_id)
    .single();

  if (clientError || !client) {
    return NextResponse.json(
      { error: "Client not found" },
      { status: 404 }
    );
  }

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      client_id,
      amount: numericAmount,
      description: description || null,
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
      description: description || `تسديد من الزبون`,
      reference_id: payment.id,
      reference_type: "payment",
    });

  if (movementError) {
    await supabase.from("clients").update({ balance: currentBalance }).eq("id", client_id);
    await supabase.from("payments").delete().eq("id", payment.id);
    return NextResponse.json(
      { error: movementError.message || "Failed to record financial movement" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { success: true, payment, newBalance },
    { status: 201 }
  );
}
