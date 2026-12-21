"use client";
import { useWorkspaceRequest } from "@/features/auth/active-account";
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

import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useFormStatus } from "react-dom";
import { ValidatedForm } from "@/components/validated-form";
import { createContext, useContext, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
const CloseOnSave = createContext<(() => void) | undefined>(undefined);
export function FormDialog({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <CloseOnSave value={() => setOpen(false)}>{children}</CloseOnSave>
    </Dialog>
  );
}
const Saving = createContext(false);
export function WorkSubmit({
  children,
  disabled,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "type" | "asChild">) {
  const saving = useContext(Saving);
  const pending = useFormStatus().pending || saving;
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
  onSaved,
  onSuccess,
  onSaving,
}: {
  team: number;
  op: string;
  id?: number;
  children: React.ReactNode;
  className?: string;
  confirmText?: string;
  confirmDescription?: string;
  confirmLabel?: string;
  onSuccess?: () => void;
  onSaved?: (data: FormData) => void;
  onSaving?: (saving: boolean) => void;
}) {
  const send = useWorkspaceRequest();
  const router = useRouter();
  const close = useContext(CloseOnSave);
  const [revision, bump] = useState(0);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<FormData | null>(null);
  async function save(data: FormData) {
    setConfirmation(null);
    setMessage("");
    setPending(true);
    onSaving?.(true);
    try {
      const res = await send(data);
      const result = await res.json();
      if (!res.ok) {
        setPending(false);
        if (result.field) return { error: result.error as string, field: result.field as string };
        setMessage(result.error);
        return;
      }
      if (onSaved) {
        setPending(false);
        onSaved(data);
        return;
      }
      if (result.redirect) {
        sessionStorage.setItem("emp-saved", "1");
        location.assign(result.redirect);
        return;
      }
      setPending(false);
      if (op === "password") bump((x) => x + 1);
      (onSuccess ?? close)?.();
      router.refresh();
      toast.success("已保存");
    } catch {
      setMessage("保存失败，请刷新后重试");
      setPending(false);
    } finally {
      onSaving?.(false);
    }
  }
  return (
    <ValidatedForm
      key={revision}
      className={className}
      save={async (data) => {
        if (pending) return;
        if (confirmText) setConfirmation(data);
        else return save(data);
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
    </ValidatedForm>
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
