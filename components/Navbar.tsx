"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  return (
    <nav className="navbar-pda sticky top-0 z-50 pda-shadow">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 md:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 pda-text-shadow">
            <span className="text-lg font-bold font-pda">DAIRY</span>
          </div>
          <div className="hidden md:block">
            <span className="text-sm font-medium opacity-90">
              وكالة الألبان
            </span>
          </div>
        </div>

        <div className="hidden items-center gap-4 md:flex">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
              <span className="text-xs font-bold">م</span>
            </div>
            <span className="text-sm font-medium">المستخدم الحالي</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLogout}
            className="btn-pda-blue hidden items-center gap-2 px-3 py-2 text-sm md:flex"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>

          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 md:hidden"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-white/10 px-4 py-3 md:hidden">
          <div className="mb-3 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
              <span className="text-xs font-bold">م</span>
            </div>
            <span className="text-sm font-medium">المستخدم الحالي</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="btn-pda-blue flex w-full items-center justify-center gap-2 px-3 py-2 text-sm"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      )}
    </nav>
  );
}
