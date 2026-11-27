"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Sector } from "@/lib/types/sales";

interface SecteursModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectors: Sector[];
  selectedSectorId: string | null;
  onSelectSector: (sectorId: string | null) => void;
}

export default function SecteursModal({
  open,
  onOpenChange,
  sectors,
  selectedSectorId,
  onSelectSector,
}: SecteursModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="fixed bottom-0 left-0 right-0 top-auto max-h-[85vh] w-full translate-x-0 translate-y-0 rounded-t-2xl border-t-0 border-x-0 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-center text-lg font-bold text-black">
            Secteurs
          </DialogTitle>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-1 overflow-y-auto px-4">
          <button
            type="button"
            onClick={() => {
              onSelectSector(null);
              onOpenChange(false);
            }}
            className={`w-full rounded-lg px-4 py-3 text-center text-sm font-medium transition-colors ${
              selectedSectorId === null
                ? "bg-emerald-500 text-black"
                : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
            }`}
          >
            الكل
          </button>
          {sectors.map((sector) => (
            <button
              key={sector.id}
              type="button"
              onClick={() => {
                onSelectSector(sector.id);
                onOpenChange(false);
              }}
              className={`w-full rounded-lg px-4 py-3 text-center text-sm font-medium transition-colors ${
                selectedSectorId === sector.id
                  ? "bg-emerald-500 text-black"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              {sector.code} {sector.name}
            </button>
          ))}
        </div>
        <div className="p-4 pt-0">
          <Button
            type="button"
            variant="outline"
            className="w-full py-3 text-base font-bold"
            onClick={() => onOpenChange(false)}
          >
            Annuler
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
