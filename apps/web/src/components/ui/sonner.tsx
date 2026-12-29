"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useThemeMode } from "@/lib/theme"

const Toaster = (props: ToasterProps) => {
  // Los modos se llaman igual que los de sonner: light, dark y system.
  const mode = useThemeMode((s) => s.mode)
  return (
    <Sonner
      theme={mode}
      // Los avisos salen arriba, para no tapar los botones de guardar; en celular, debajo de la barra del taller.
      mobileOffset={{ top: "4rem" }}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
