"use client"

import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

function Input({
  className,
  type,
  autoComplete,
  name,
  ...props
}: React.ComponentProps<"input">) {
  const isSecret = type === "password"
  const [supportsTextSecurity, setSupportsTextSecurity] = React.useState(true)

  React.useEffect(() => {
    if (
      isSecret &&
      typeof window !== "undefined" &&
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function"
    ) {
      setSupportsTextSecurity(CSS.supports("-webkit-text-security", "disc"))
    }
  }, [isSecret])

  const useMaskedText = isSecret && supportsTextSecurity
  const resolvedType = useMaskedText ? "text" : type
  const secretAttrs = isSecret
    ? {
        name: name || "salges_access_key",
        autoComplete: autoComplete ?? (resolvedType === "password" ? "new-password" : "off"),
        autoCorrect: "off",
        autoCapitalize: "none",
        spellCheck: false,
        "data-lpignore": "true",
        "data-1p-ignore": "true",
        "data-bwignore": "true",
        "data-form-type": "other",
      }
    : { name, autoComplete }

  return (
    <InputPrimitive
      type={resolvedType}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        useMaskedText && "salges-masked-secret",
        className
      )}
      {...secretAttrs}
      {...props}
    />
  )
}

export { Input }
