"use client";

import React from "react";

export const CardboardBoxIcon = React.memo(function CardboardBoxIcon({
  className = "h-7 w-7",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Back flaps */}
      <path d="M32 10L54 20L32 30L10 20L32 10Z" fill="#d9a05b" />
      <path d="M10 20L4 14L26 5L32 10L10 20Z" fill="#e6b576" />
      <path d="M54 20L60 14L38 5L32 10L54 20Z" fill="#c88d47" />
      {/* Left body */}
      <path d="M10 20V46L32 56V30L10 20Z" fill="#c68b45" />
      {/* Right body */}
      <path d="M54 20V46L32 56V30L54 20Z" fill="#a56c2a" />
      {/* Front open flaps */}
      <path d="M10 20L32 30L24 38L4 27L10 20Z" fill="#e3b171" />
      <path d="M54 20L32 30L40 38L60 27L54 20Z" fill="#d49b56" />
    </svg>
  );
});

export const ProductIllustration = React.memo(function ProductIllustration({
  code,
  imageUrl,
  size = "sm",
}: {
  code: string;
  imageUrl?: string | null;
  size?: "sm" | "lg";
}) {
  const dim = size === "lg" ? "h-24 w-20" : "h-14 w-12";

  if (imageUrl) {
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0 overflow-hidden`}>
        <img
          src={imageUrl}
          alt={code}
          className="h-full w-full object-contain drop-shadow-2xs"
        />
      </div>
    );
  }

  if (code === "1010") {
    // Salim Lait Frais tall blue/green carton
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-7 rounded-xs border border-sky-900/30 bg-gradient-to-b from-[#0b4f9f] via-white to-[#4caf50] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
          <span className="text-[7px] font-black text-white leading-none">
            Salim
          </span>
          <span className="text-[6px] font-extrabold text-sky-900 bg-white/90 px-0.5 rounded-2xs leading-tight text-center">
            LAIT FRAIS
          </span>
          <span className="text-[6px] font-bold text-white leading-none">
            47cl
          </span>
        </div>
      </div>
    );
  }

  if (code === "1030") {
    // Blédilait Croissance pouch
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-full rounded-md border border-teal-700/30 bg-gradient-to-b from-[#2f7d6d] via-[#eef7f5] to-[#cde7e1] flex flex-col items-center justify-between p-1 shadow-2xs">
          <span className="text-[6px] font-bold text-white bg-amber-600 px-1 rounded-full">
            blédina
          </span>
          <span className="text-[8px] font-black text-sky-900 leading-none">
            Blédilait
          </span>
          <span className="text-[6px] font-bold text-rose-600 leading-none">
            CROISSANCE
          </span>
        </div>
      </div>
    );
  }

  if (code === "1040" || code === "1050") {
    // Salim 1L / 1/2L Entier blue/green carton
    const isHalf = code === "1050";
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div
          className={`${
            isHalf ? "h-4/5 w-7" : "h-full w-8"
          } rounded-xs border border-sky-600/30 bg-gradient-to-b from-[#0288d1] via-[#e1f5fe] to-[#2e7d32] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs`}
        >
          <span className="text-[7px] font-black text-white leading-none">
            Salim
          </span>
          <div className="h-3 w-3 rounded-full bg-white/90 border border-emerald-500" />
          <span className="text-[6px] font-bold text-white leading-none">
            {isHalf ? "1/2L" : "1L"}
          </span>
        </div>
      </div>
    );
  }

  if (code === "1070") {
    // Twin Danone Max bottles
    return (
      <div className={`flex items-center justify-center gap-0.5 ${dim} shrink-0`}>
        <div className="h-full w-5 rounded-t-md rounded-b-xs border border-sky-800/30 bg-gradient-to-b from-sky-800 via-white to-rose-500 flex flex-col items-center justify-between py-1">
          <span className="text-[5px] font-black text-white">DANONE</span>
          <span className="text-[6px] font-black text-rose-600">MAX</span>
          <span className="text-[5px] text-white font-bold">250g</span>
        </div>
        <div className="h-full w-5 rounded-t-md rounded-b-xs border border-sky-800/30 bg-gradient-to-b from-sky-800 via-white to-amber-400 flex flex-col items-center justify-between py-1">
          <span className="text-[5px] font-black text-white">DANONE</span>
          <span className="text-[6px] font-black text-rose-600">MAX</span>
          <span className="text-[5px] text-sky-900 font-bold">250g</span>
        </div>
      </div>
    );
  }

  if (code === "1072") {
    // Danone Max 440G carton
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-8 rounded-xs border border-blue-900/30 bg-gradient-to-b from-[#1e3a8a] via-white to-rose-100 flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
          <span className="text-[7px] font-black text-white leading-none">
            دانون
          </span>
          <span className="text-[7px] font-extrabold text-rose-600 leading-none">
            ماكس
          </span>
          <span className="text-[6px] font-bold text-blue-900 leading-none">
            440G
          </span>
        </div>
      </div>
    );
  }

  // Default dairy product illustration
  return (
    <div className={`flex items-center justify-center ${dim} shrink-0`}>
      <div className="h-full w-8 rounded-xs border border-sky-700/30 bg-gradient-to-b from-[#0284c7] via-white to-[#bae6fd] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
        <span className="text-[6px] font-black text-white leading-none">
          SALGES
        </span>
        <span className="text-[7px] font-extrabold text-sky-900 leading-none">
          {code}
        </span>
        <span className="text-[5px] font-bold text-sky-800 leading-none">
          FRAIS
        </span>
      </div>
    </div>
  );
});
