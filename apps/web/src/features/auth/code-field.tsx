"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { FieldInput, useClearField } from "@/components/validated-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CodeField({ allowRecovery = false, large = false }) {
  const clear = useClearField();
  const [recovery, setRecovery] = useState(false);
  return (
    <div className="grid gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="auth-code">{recovery ? "一次性恢复码" : "6 位动态验证码"}</Label>
        {allowRecovery && (
          <Button
            type="button"
            className="h-auto p-0 text-xs"
            variant="link"
            onClick={() => {
              clear?.("code");
              setRecovery(!recovery);
            }}
          >
            {recovery ? "使用动态验证码" : "使用恢复码"}
          </Button>
        )}
      </div>
      <FieldInput
        key={String(recovery)}
        id="auth-code"
        name="code"
        data-required={recovery ? "请输入恢复码" : "请输入 6 位动态验证码"}
        required
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        type="text"
        inputMode={recovery ? "text" : "numeric"}
        pattern={recovery ? undefined : "[0-9]{6}"}
        maxLength={recovery ? 64 : 6}
        placeholder={recovery ? "请输入一组未使用的恢复码" : "000000"}
        className={cn(
          large && "h-12",
          !recovery && "text-center font-mono text-lg tracking-[0.5em] md:text-lg",
        )}
      />
    </div>
  );
}
