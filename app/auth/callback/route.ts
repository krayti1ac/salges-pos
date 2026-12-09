import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await createClient();
    await supabase.auth.exchangeCodeForSession(code);
  }

  const url = requestUrl.origin;
  const headers = new Headers();
  headers.set("Location", `${url}${next}`);

  return NextResponse.redirect(url, {
    status: 307,
    headers,
  });
}
