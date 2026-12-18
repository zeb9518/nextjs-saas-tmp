"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff, LoaderCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PasswordField({ signup }: { signup: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-2.5">
      <Label htmlFor="password">密码</Label>
      <div className="relative">
        <Input
          id="password"
          name="password"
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

export function SubmitButton({ signup }: { signup: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className="h-11 w-full">
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" />
          {signup ? "正在注册…" : "正在登录…"}
        </>
      ) : (
        <>
          {signup ? "注册并登录" : "登录"}
          <ArrowRight />
        </>
      )}
    </Button>
  );
}
