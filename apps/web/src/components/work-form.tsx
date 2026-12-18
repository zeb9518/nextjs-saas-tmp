"use client";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";

import { toast } from "sonner";
import { createContext, useContext, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
const Saving = createContext(false);
export function WorkSubmit({
  children,
  disabled,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "type" | "asChild">) {
  const pending = useContext(Saving);
  return (
    <Button
      {...props}
      type="submit"
      className={cn("relative", className)}
      disabled={pending || disabled}
      aria-busy={pending}
    >
      <span className={cn("inline-flex items-center gap-2", pending && "invisible")}>
        {children}
      </span>
      {pending && (
        <span className="absolute inset-0 grid place-items-center">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          <span className="sr-only">保存中…</span>
        </span>
      )}
    </Button>
  );
}
export function WorkForm({
  team,
  op,
  id,
  children,
  className = "",
  confirmText,
  confirmDescription,
  confirmLabel,
}: {
  team: number;
  op: string;
  id?: number;
  children: React.ReactNode;
  className?: string;
  confirmText?: string;
  confirmDescription?: string;
  confirmLabel?: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<FormData | null>(null);
  async function save(data: FormData) {
    setConfirmation(null);
    setMessage("");
    setPending(true);
    try {
      const res = await fetch("/api/workspace", { method: "POST", body: data });
      const result = await res.json();
      if (!res.ok) {
        setMessage(result.error);
        setPending(false);
        return;
      }
      sessionStorage.setItem("emp-saved", "1");
      if (result.redirect) location.assign(result.redirect);
      else location.reload();
    } catch {
      setMessage("保存失败，请刷新后重试");
      setPending(false);
    }
  }
  return (
    <form
      method="post"
      action="/api/workspace"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const data = new FormData(e.currentTarget);
        if (confirmText) setConfirmation(data);
        else void save(data);
      }}
    >
      {confirmText && (
        <AlertDialog
          open={!!confirmation}
          onOpenChange={(open) => {
            if (!open) setConfirmation(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmText}</AlertDialogTitle>
              <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                type="button"
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => confirmation && save(confirmation)}
              >
                {confirmLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <input type="hidden" name="team" value={team} />
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id ?? 0} />
      <Saving value={pending}>{children}</Saving>

      {message && (
        <p role="alert" className="text-destructive text-sm">
          {message}
        </p>
      )}
    </form>
  );
}
export function SavedNotice() {
  useEffect(() => {
    if (sessionStorage.getItem("emp-saved")) {
      sessionStorage.removeItem("emp-saved");
      toast.success("已保存");
    }
  }, []);
  return null;
}
