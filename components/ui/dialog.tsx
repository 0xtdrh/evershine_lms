"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"
import { L } from "@/lib/i18n/client"
import { ask } from "@/components/ui/confirm-dialog"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  fullOnMobile = false,
  keepTyped = true,
  onPointerDownOutside,
  onInteractOutside,
  onEscapeKeyDown,
  onInputCapture,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  /** S15 (owner plan 30/11): on a phone the window fills the screen and slides up from the bottom; from sm up it is the normal centred window */
  fullOnMobile?: boolean
  /** S955 (owner 15/12): once something was typed, a tap outside / Escape / × asks «close without saving?» first. false = old behaviour */
  keepTyped?: boolean
}) {
  // the content mounts again each time the window opens, so «typed» starts clean every time
  const typed = React.useRef(false)
  const asking = React.useRef(false)
  const closer = React.useRef<HTMLButtonElement>(null)
  const confirmClose = (e: { preventDefault: () => void; detail?: unknown }) => {
    if (!keepTyped || !typed.current) return
    e.preventDefault()
    // a tap on the question itself (on a touch screen Radix reports it AFTER the answer) never asks again
    const t = (e.detail as { originalEvent?: Event } | null | undefined)?.originalEvent?.target as Element | null | undefined
    if (t && typeof t.closest === 'function' && t.closest('[data-tn-ask]')) return
    if (asking.current) return
    asking.current = true
    void ask(L('Close without saving? What you typed will be lost.', 'تقفل من غير حفظ؟ اللي كتبته هيضيع.'), { yes: L('Close', 'اقفل'), no: L('Stay', 'خليني'), danger: true }).then((ok) => {
      asking.current = false
      if (!ok) return
      typed.current = false
      closer.current?.click()
    })
  }
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid grid-cols-1 w-[calc(100%-2rem)] max-w-[calc(100%-2rem)] max-sm:w-full -translate-x-1/2 -translate-y-1/2 gap-4 rounded-3xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-2xl duration-100 outline-none sm:max-w-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          // S325 (screens batch 3, owner 4/12): on a phone every window is a sheet from the bottom (full width, rounded top,
          // scrolls inside, safe area kept) — unless the screen asked for a full page (fullOnMobile)
          !fullOnMobile && "max-sm:top-auto max-sm:bottom-0 max-sm:max-w-none max-sm:translate-y-0 max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:rounded-b-none max-sm:rounded-t-3xl max-sm:border-x-0 max-sm:border-b-0 max-sm:pt-6 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] max-sm:data-open:zoom-in-100 max-sm:data-open:slide-in-from-bottom-8 max-sm:duration-200",
          className,
          fullOnMobile && "max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-none max-sm:content-start max-sm:rounded-none max-sm:border-0 max-sm:pt-12 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] max-sm:duration-200 max-sm:data-open:zoom-in-100 max-sm:data-open:slide-in-from-bottom-8 motion-reduce:animate-none"
        )}
        {...props}
        onInputCapture={(e) => { typed.current = true; onInputCapture?.(e) }}
        onPointerDownOutside={(e) => { onPointerDownOutside?.(e); if (!e.defaultPrevented) confirmClose(e) }}
        onInteractOutside={(e) => { onInteractOutside?.(e); if (!e.defaultPrevented) confirmClose(e) }}
        onEscapeKeyDown={(e) => { onEscapeKeyDown?.(e); if (!e.defaultPrevented) confirmClose(e) }}
      >
        {children}
        {/* S955: closes the window after «close without saving?» was answered yes */}
        <DialogPrimitive.Close ref={closer} tabIndex={-1} aria-hidden className="hidden" />
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-2 end-2"
              size="icon-sm"
              onClick={(e) => confirmClose(e)}
            >
              <XIcon
              />
              <span className="sr-only">{L("Close", "اقفل")}</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 pe-8", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">{L("Close", "اقفل")}</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
