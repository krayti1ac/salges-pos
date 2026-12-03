"use client";

import React, { useEffect, useState } from "react";

export interface NoSavePasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** When true, displays the text unmasked (e.g. eye toggle). */
  revealed?: boolean;
}

/**
 * Masked secret input that avoids native `<input type="password">` on Chromium/WebKit
 * (Edge, Chrome, Safari) by using `type="text"` with CSS `-webkit-text-security: disc`.
 * This prevents Microsoft Edge / Chrome Password Manager from showing "Save password?"
 * popup prompts while preserving visual masking on every browser (with automatic
 * fallback to `type="password"` on browsers without `-webkit-text-security` support).
 */
export function NoSavePasswordInput({
  revealed = false,
  className = "",
  autoComplete,
  name,
  ...rest
}: NoSavePasswordInputProps) {
  const [supportsTextSecurity, setSupportsTextSecurity] = useState(true);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function"
    ) {
      setSupportsTextSecurity(CSS.supports("-webkit-text-security", "disc"));
    }
  }, []);

  const useMaskedText = !revealed && supportsTextSecurity;
  const resolvedType = revealed ? "text" : supportsTextSecurity ? "text" : "password";
  const resolvedAutoComplete =
    autoComplete ?? (resolvedType === "password" ? "new-password" : "off");

  return (
    <input
      {...rest}
      type={resolvedType}
      name={name || "salges_access_key"}
      autoComplete={resolvedAutoComplete}
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      data-lpignore="true"
      data-1p-ignore="true"
      data-bwignore="true"
      data-form-type="other"
      className={useMaskedText ? `${className} salges-masked-secret`.trim() : className}
    />
  );
}
