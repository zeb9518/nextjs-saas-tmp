"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff, LoaderCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldInput } from "@/components/validated-form";
import { Label } from "@/components/ui/label";

export function PasswordField({ signup }: { signup: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-2.5 has-[[aria-invalid=true]]:[&>p]:hidden">
      <Label htmlFor="password">密码</Label>
      <div className="relative">
        <FieldInput
          id="password"
          name="password"
          data-required="请输入密码"
          type={visible ? "text" : "password"}
          required
          minLength={signup ? 12 : 1}
          maxLength={256}
          placeholder="请输入密码"
          autoComplete={signup ? "new-password" : "current-password"}
          className="h-11 pe-12"
          aria-describedby={signup ? "password-help" : undefined}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute end-1 top-1 text-muted-foreground"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "隐藏密码" : "显示密码"}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
      {signup && (
        <p id="password-help" className="text-sm text-muted-foreground">
          至少使用 12 个字符。
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ signup, verify }: { signup?: boolean; verify?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className="h-11 w-full">
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" />
          {verify ? "正在验证…" : signup ? "正在注册…" : "正在登录…"}
        </>
      ) : (
        <>
          {verify ? "验证并登录" : signup ? "注册并登录" : "登录"}
          <ArrowRight />
        </>
      )}
    </Button>
  );
}
