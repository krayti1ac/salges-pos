import { ReactNode } from "react";
import Navbar from "@/components/Navbar";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background font-sans">
      <Navbar />
      {children}
    </div>
  );
}
