import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import {
  DEFAULT_TRUCK_CATALOG,
  getSharedSellerTruckItems,
  getSharedYocomCatalog,
} from "@/lib/shared-truck-store";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");

  try {
    const supabase = await createClient();

    let dbQuery = supabase
      .from("products")
      .select("id, code, designation, pu, ref, packaging_qty, category, image_url, stock")
      .order("code", { ascending: true });

    if (query && query.trim().length > 0) {
      dbQuery = dbQuery.or(`designation.ilike.%${query}%,code.ilike.%${query}%`).limit(50);
    } else {
      dbQuery = dbQuery.limit(300);
    }

    const { data: products, error } = await dbQuery;

    if (!error && products && products.length > 0) {
      const list = products.map((p: any) => {
        const rawDes = p.designation || p.name || `Article ${p.code}`;
        const bareDes = String(rawDes).replace(new RegExp(`^${p.code}\\s+`), '').trim() || rawDes;
        return {
          id: p.id,
          code: p.code,
          designation: bareDes,
          pu: Number(p.pu) || 0,
          ref: p.ref || null,
          packaging_qty: Number(p.packaging_qty) || 1,
          stock: Number(p.stock) || 0,
          category: p.category || null,
          image_url: p.image_url || null,
          truck_stock: Number(p.stock) || 0,
          synced_at: new Date().toISOString(),
        };
      });
      return NextResponse.json({ products: list });
    }
  } catch (err) {
    console.warn("Falling back to shared/local product list:", err);
  }

  const [shared, yocomCatalog] = await Promise.all([
    getSharedSellerTruckItems(),
    getSharedYocomCatalog(),
  ]);

  const yocomByCode = new Map(yocomCatalog.map((item) => [item.code.toUpperCase(), item]));
  const yocomByRef = new Map(yocomCatalog.map((item) => [item.ref.toUpperCase(), item]));

  const mergedMap = new Map<string, {
    id: string;
    code: string;
    designation: string;
    pos_name: string | null;
    pu: number;
    ref: string | null;
    packaging_qty: number;
    category: string | null;
    stock: number;
    image_url: string | null;
  }>();

  if (shared && shared.length > 0) {
    for (const s of shared) {
      const codeUpper = String(s.product.code || "").toUpperCase();
      const refUpper = String(s.product.ref || "").toUpperCase();
      const yMatch = yocomByCode.get(codeUpper) || yocomByRef.get(refUpper);
      mergedMap.set(codeUpper, {
        id: s.product.id,
        code: s.product.code,
        designation: s.product.designation,
        pos_name: yMatch?.posName || null,
        pu: s.product.pu,
        ref: s.product.ref,
        packaging_qty: s.product.packaging_qty,
        category: s.product.category,
        stock: s.stock,
        image_url: s.product.image_url,
      });
    }
    for (const y of yocomCatalog) {
      const codeUpper = y.code.toUpperCase();
      if (!mergedMap.has(codeUpper)) {
        mergedMap.set(codeUpper, {
          id: `prod-${y.code}`,
          code: y.code,
          designation: y.designation,
          pos_name: y.posName || null,
          pu: y.pu,
          ref: y.ref,
          packaging_qty: y.packaging_qty,
          category: y.category,
          stock: 0,
          image_url: null,
        });
      }
    }
  } else {
    const fallbackList = yocomCatalog.length > 0 ? yocomCatalog : DEFAULT_TRUCK_CATALOG.map((p) => ({ ...p, posName: "" }));
    for (const p of fallbackList) {
      mergedMap.set(p.code.toUpperCase(), {
        id: `prod-${p.code}`,
        code: p.code,
        designation: p.designation,
        pos_name: p.posName || null,
        pu: p.pu,
        ref: p.ref,
        packaging_qty: p.packaging_qty,
        category: p.category,
        stock: p.stock,
        image_url: null,
      });
    }
  }

  const baseList = Array.from(mergedMap.values());

  const list = baseList
    .filter((p) => {
      if (!query || !query.trim()) return true;
      const q = query.toLowerCase();
      return (
        p.code.toLowerCase().includes(q) ||
        p.designation.toLowerCase().includes(q) ||
        (p.ref && p.ref.toLowerCase().includes(q)) ||
        (p.pos_name && p.pos_name.toLowerCase().includes(q))
      );
    })
    .map((p) => ({
      ...p,
      truck_stock: p.stock,
      synced_at: new Date().toISOString(),
    }));

  return NextResponse.json({ products: list });
}
