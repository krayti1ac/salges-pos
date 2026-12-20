import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { Client } from "@/types";
import { getClientsByAgency } from "@/lib/actions/clients";
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session";

export async function GET(request: Request) {
  const auth = await requireSellerSessionApi();
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const agencyId = searchParams.get("agencyId") || searchParams.get("agency_id");
  const sellerCode = searchParams.get("sellerCode") || searchParams.get("seller_code");

  const includeClosed = searchParams.get("includeClosed") === "1";

  // If agencyId or sellerCode is specified, return isolated clients directly
  if (agencyId || sellerCode) {
    const clients = await getClientsByAgency(agencyId || undefined, sellerCode || undefined);
    const activeScoped = includeClosed
      ? clients
      : clients.filter((c) => c.shop_status !== "FERME" && c.is_active !== false);
    const filtered = query
      ? activeScoped.filter(
          (c) =>
            c.name.toLowerCase().includes(query.toLowerCase()) ||
            c.code.toLowerCase().includes(query.toLowerCase()) ||
            (c.phone && c.phone.includes(query))
        )
      : activeScoped;
    return NextResponse.json({ clients: filtered });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      let clientsQuery = supabase
        .from("clients")
        .select("*")
        .eq("seller_id", user.id)
        .order("name", { ascending: true });

      if (query && query.trim().length > 0) {
        clientsQuery = clientsQuery.or(`name.ilike.%${query}%,phone.ilike.%${query}%`);
      }

      const { data: clients, error: clientsError } = await clientsQuery;

      if (!clientsError && clients && clients.length > 0) {
        const clientList = clients as Client[];
        const clientIds = clientList.map((c) => c.id).filter(Boolean);

        const invoiceTotals = new Map<string, number>();
        const paymentTotals = new Map<string, number>();

        if (clientIds.length > 0) {
          const [{ data: sales }, { data: payments }] = await Promise.all([
            supabase.from("sales").select("client_id, total, status").in("client_id", clientIds),
            supabase.from("payments").select("client_id, amount").in("client_id", clientIds),
          ]);

          for (const sale of sales || []) {
            if (String(sale.status || "").toLowerCase() === "cancelled") continue;
            invoiceTotals.set(sale.client_id, (invoiceTotals.get(sale.client_id) || 0) + Number(sale.total));
          }
          for (const pay of payments || []) {
            paymentTotals.set(pay.client_id, (paymentTotals.get(pay.client_id) || 0) + Number(pay.amount));
          }
        }

        const clientsWithBalance = clientList.map((client) => ({
          ...client,
          balance: (invoiceTotals.get(client.id) || 0) - (paymentTotals.get(client.id) || 0),
        }));

        return NextResponse.json({ clients: clientsWithBalance });
      }
    }
  } catch {
    // Supabase unavailable or offline
  }

  // Offline / fallback response
  const fallbackClients = await getClientsByAgency();
  const visibleFallback = includeClosed
    ? fallbackClients
    : fallbackClients.filter((c) => c.shop_status !== "FERME" && c.is_active !== false);
  return NextResponse.json({ clients: visibleFallback });
}

export async function POST(request: Request) {
  const auth = await requireSellerSessionApi();
  if ("response" in auth) return auth.response;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();

  const {
    name,
    phone,
    address,
    sector,
    ice,
    fridge_number,
    email,
    type,
    prix_type,
    qr_code,
  } = body;

  if (!name) {
    return NextResponse.json(
      { error: "Name is required" },
      { status: 400 }
    );
  }

  const { data: client, error } = await supabase
    .from("clients")
    .insert({
      name,
      phone: phone || null,
      address: address || null,
      sector: sector || null,
      ice: ice || null,
      fridge_number: fridge_number ? String(fridge_number).trim().toUpperCase() || null : null,
      email: email || null,
      type: type || null,
      prix_type: prix_type || null,
      qr_code: qr_code || null,
      seller_id: user.id,
      balance: 0,
    })
    .select("*")
    .single();

  if (error || !client) {
    return NextResponse.json(
      { error: error?.message || "Failed to create client" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, client }, { status: 201 });
}
