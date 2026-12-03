"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, FileSearch, Calendar, User, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createClient } from "@/lib/supabase/client";
import type { Sale } from "@/lib/types/sales";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";

interface SaleWithDetails extends Sale {
  clientName: string;
  sellerName: string;
  discount: number;
  regAmount: number;
  checkNumber: string | null;
  dueDate: string | null;
}

interface SaleRow {
  id: string;
  invoice_number: string;
  client_id: string;
  seller_id: string;
  total: number;
  payment_method: string;
  created_at: string;
  discount: number;
  reg_amount: number;
  check_number: string | null;
  due_date: string | null;
  clients: { name: string } | { name: string }[] | null;
  profiles: { full_name: string } | { full_name: string }[] | null;
}

export default function SalesPage() {
  const router = useRouter();
  const [sales, setSales] = useState<SaleWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState(() => getTodayLocalDate());
  const [dateTo, setDateTo] = useState(() => getTodayLocalDate());
  const [clientName, setClientName] = useState("");

  const fetchSales = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        toast.error("يرجى تسجيل الدخول لعرض المبيعات");
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("sales")
        .select(`
          id,
          invoice_number,
          client_id,
          seller_id,
          total,
          payment_method,
          created_at,
          clients:client_id (name),
          profiles:seller_id (full_name)
        `)
        .eq("seller_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const mapped: SaleWithDetails[] = (data as SaleRow[] || []).map((row) => ({
        id: row.id,
        invoiceNumber: row.invoice_number,
        clientId: row.client_id,
        sellerId: row.seller_id,
        total: row.total,
        paymentMethod: row.payment_method,
        createdAt: row.created_at,
        discount: row.discount,
        regAmount: row.reg_amount,
        checkNumber: row.check_number,
        dueDate: row.due_date,
        clientName: Array.isArray(row.clients) ? row.clients[0]?.name || "" : row.clients?.name || "",
        sellerName: Array.isArray(row.profiles) ? row.profiles[0]?.full_name || "" : row.profiles?.full_name || "",
      }));

      setSales(mapped);
    } catch (error) {
      console.error("Error fetching sales:", error);
      toast.error("فشل تحميل المبيعات");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
     
    fetchSales();
  }, [fetchSales]);

  const filteredSales = useMemo(() => {
    return sales.filter((sale) => {
      if (!isDateInRange(sale.createdAt, dateFrom, dateTo)) return false;
      if (clientName && !sale.clientName.toLowerCase().includes(clientName.toLowerCase())) return false;
      return true;
    });
  }, [sales, dateFrom, dateTo, clientName]);

  const handleDateFromChange = (value: string) => {
    setDateFrom(value);
    if (value && dateTo && value > dateTo) {
      setDateTo(value);
    }
  };

  const handleDateToChange = (value: string) => {
    setDateTo(value);
    if (value && dateFrom && value < dateFrom) {
      setDateFrom(value);
    }
  };

  const resetFilters = () => {
    const today = getTodayLocalDate();
    setDateFrom(today);
    setDateTo(today);
    setClientName("");
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("ar-SA");
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <div className="mx-auto max-w-6xl p-4 md:p-8">
        <div className="mb-6 flex items-center gap-4">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
          >
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-3">
            <FileSearch className="h-8 w-8" />
            <h1 className="text-2xl font-bold text-foreground">مراجعة المبيعات</h1>
          </div>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>بحث وتصفية</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  <Calendar className="ml-2 inline h-4 w-4" />
                  من تاريخ
                </label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => handleDateFromChange(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  <Calendar className="ml-2 inline h-4 w-4" />
                  إلى تاريخ
                </label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => handleDateToChange(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  <User className="ml-2 inline h-4 w-4" />
                  اسم العميل
                </label>
                <Input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="بحث باسم العميل..."
                  className="w-full"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Button variant="outline" onClick={resetFilters}>
                <Search className="ml-2 h-4 w-4" />
                إعادة تعيين
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>الفواتير ({filteredSales.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-8 text-center text-muted-foreground">جاري التحميل...</div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">العميل</TableHead>
                      <TableHead className="text-right">المجموع</TableHead>
                      <TableHead className="text-right">طريقة الدفع</TableHead>
                      <TableHead className="text-right">البائع</TableHead>
                      <TableHead className="text-center">عرض</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSales.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground">
                          لا توجد نتائج مطابقة
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredSales.map((sale) => (
                        <TableRow
                          key={sale.id}
                          className="cursor-pointer"
                          onClick={() => {
                            router.push(`/sales/${sale.id}`);
                          }}
                        >
                          <TableCell className="font-mono text-xs">
                            <div className="flex flex-col">
                              <span>{formatDate(sale.createdAt)}</span>
                              <span className="text-xs text-zinc-500">{formatTime(sale.createdAt)}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium">{sale.clientName}</TableCell>
                          <TableCell className="font-mono font-bold">
                            {formatAmount(sale.total)}
                          </TableCell>
                          <TableCell>
                            <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs font-medium dark:bg-zinc-800">
                              {sale.paymentMethod === "cash" ? "نقدي" : sale.paymentMethod === "cheque" ? "شيك" : sale.paymentMethod === "credit" ? "آجل" : sale.paymentMethod}
                            </span>
                          </TableCell>
                          <TableCell>{sale.sellerName}</TableCell>
                          <TableCell className="text-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                router.push(`/sales/${sale.id}`);
                              }}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}