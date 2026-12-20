"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Copy, LoaderCircle, ShieldCheck, Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { beginEnrollment, changeAuthenticator, markIntroSeen } from "@/app/authenticator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldInput, ValidatedForm } from "@/components/validated-form";
import { Label } from "@/components/ui/label";
import { CodeField } from "@/features/auth/code-field";

function AuthenticatorDownloads() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 text-xs text-muted-foreground">
      <span>下载 App</span>
      <a
        className="inline-flex min-h-7 items-center gap-0.5 font-medium text-foreground hover:text-primary"
        href="https://apps.apple.com/app/google-authenticator/id388497605"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="iPhone 在 App Store 下载"
      >
        iPhone <ArrowUpRight className="size-3.5" aria-hidden />
      </a>
      <a
        className="inline-flex min-h-7 items-center gap-0.5 font-medium text-foreground hover:text-primary"
        href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Android 在 Google Play 下载"
      >
        Android <ArrowUpRight className="size-3.5" aria-hidden />
      </a>
    </div>
  );
}

async function copyValue(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("已复制" + label);
  } catch {
    toast.error("请手动选择并复制" + label + "。");
  }
}

export function Authenticator({ enabled, intro = false }: { enabled: boolean; intro?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(intro);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ key: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  useEffect(() => {
    if (intro)
      void markIntroSeen().catch(() => toast.error("未能保存引导状态，刷新后可能再次显示。"));
  }, [intro]);

  function close() {
    setOpen(false);
    setSetup(null);
    setCodes(null);
  }

  async function start() {
    if (busy) return;
    if (!enabled) {
      setBusy(true);
      try {
        const result = await beginEnrollment();
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        setSetup(result);
      } catch {
        toast.error("无法生成二维码，请稍后重试。");
        return;
      } finally {
        setBusy(false);
      }
    }
    setOpen(true);
  }

  async function submit(data: FormData) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await changeAuthenticator(data);
      if ("error" in result) return result;
      if (result.codes) {
        setSetup(null);
        setCodes(result.codes);
      } else {
        close();
        toast.success("已关闭二次验证");
      }
      if (!intro) router.refresh();
    } catch {
      return { error: "操作未完成，请刷新页面确认二次验证状态。" };
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!intro && (
        <section
          className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between"
          aria-labelledby="totp-heading"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h4 id="totp-heading" className="flex items-center gap-2 font-medium">
                <Smartphone className="size-4" aria-hidden />
                Google Authenticator
              </h4>
              <Badge variant={enabled ? "default" : "secondary"}>
                {enabled ? "已开启" : "未开启"}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {enabled
                ? "更换手机前，请确认可以使用验证器或恢复码。"
                : "开启后，登录时还需输入手机上的 6 位动态验证码。"}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={start} disabled={busy} aria-busy={busy}>
            {busy && !open && <LoaderCircle className="animate-spin" />}
            {enabled ? "关闭二次验证" : "开启二次验证"}
          </Button>
        </section>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !busy && !codes) close();
        }}
      >
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto p-4 sm:max-w-[400px] sm:p-5"
          showCloseButton={!codes && !busy}
        >
          {intro && !setup && !codes ? (
            <>
              <DialogHeader className="gap-2 text-start">
                <span className="grid size-9 place-items-center rounded-lg bg-muted">
                  <ShieldCheck className="size-6" aria-hidden />
                </span>
                <DialogTitle className="text-xl">要开启二次验证吗？</DialogTitle>
                <DialogDescription className="leading-6">
                  绑定 Google Authenticator 后，登录时还需输入手机上的 6 位动态验证码。
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-md bg-muted/70 px-2 py-1">
                <AuthenticatorDownloads />
              </div>
              <p className="text-sm leading-6 text-muted-foreground">
                可以跳过，稍后在头像菜单的「账号安全」里绑定。
              </p>
              <DialogFooter className="flex-row justify-end">
                <Button type="button" variant="outline" onClick={close} disabled={busy}>
                  暂时跳过
                </Button>
                <Button type="button" onClick={start} disabled={busy} aria-busy={busy}>
                  {busy && <LoaderCircle className="animate-spin" />}
                  立即绑定
                </Button>
              </DialogFooter>
            </>
          ) : codes ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-5" />
                  已开启二次验证
                </DialogTitle>
                <DialogDescription>
                  请将以下 8
                  组恢复码保存到安全的地方。恢复码仅显示一次，手机无法使用时，每组可代替动态验证码使用一次。
                </DialogDescription>
              </DialogHeader>
              <pre className="select-all overflow-auto rounded-md bg-muted p-3 text-center font-mono text-[11px] leading-7 sm:text-sm">
                {codes.join("\n")}
              </pre>
              <DialogFooter className="flex-row justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => copyValue(codes.join("\n"), "恢复码")}
                >
                  <Copy />
                  复制恢复码
                </Button>
                <Button type="button" onClick={close}>
                  我已保存
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader className="gap-1 text-start">
                <DialogTitle className="pe-6 text-base sm:text-lg">
                  {enabled ? "关闭二次验证" : "绑定 Google Authenticator"}
                </DialogTitle>
                <DialogDescription>
                  {enabled
                    ? "关闭后，登录将只需要账号和密码，所有剩余恢复码都会失效。"
                    : "在 App 里点「+」扫码，再输入验证码。"}
                </DialogDescription>
              </DialogHeader>
              {setup && (
                <>
                  <div className="grid justify-items-center gap-1 [&:has(details[open])>figure]:hidden">
                    <figure className="rounded-lg border bg-white">
                      <QRCodeSVG
                        value={setup.uri}
                        size={164}
                        marginSize={4}
                        title="Google Authenticator 绑定二维码"
                        className="rounded-md"
                      />
                    </figure>
                    <details className="w-full min-w-0 text-center text-sm">
                      <summary className="cursor-pointer py-1 text-xs font-medium">
                        无法扫码？手动输入密钥
                      </summary>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        在 App 中点「+」→「输入设置密钥」，账号名填 Next
                        Emp，粘贴下方密钥，类型选择「基于时间」。
                      </p>
                      <code className="my-2 block select-all rounded bg-muted p-2 text-xs break-all">
                        {setup.key}
                      </code>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => copyValue(setup.key, "密钥")}
                      >
                        <Copy />
                        复制密钥
                      </Button>
                    </details>
                    <p className="text-xs text-muted-foreground">
                      10 分钟内有效，请勿分享二维码或密钥。
                    </p>
                    <AuthenticatorDownloads />
                  </div>
                </>
              )}
              <ValidatedForm save={submit} className="grid gap-3">
                <input type="hidden" name="mode" value={enabled ? "disable" : "enable"} />
                {enabled && (
                  <div className="grid gap-2">
                    <Label htmlFor="auth-password">当前密码</Label>
                    <FieldInput
                      id="auth-password"
                      name="password"
                      data-required="请输入当前密码"
                      type="password"
                      required
                      maxLength={256}
                      autoComplete="current-password"
                    />
                  </div>
                )}
                <CodeField allowRecovery={enabled} />
                <DialogFooter className="flex-row justify-end">
                  <Button type="button" variant="outline" disabled={busy} onClick={close}>
                    取消
                  </Button>
                  <Button
                    type="submit"
                    variant={enabled ? "destructive" : "default"}
                    disabled={busy}
                    aria-busy={busy}
                  >
                    {busy && <LoaderCircle className="animate-spin" />}
                    {enabled ? "确认关闭" : "验证并开启"}
                  </Button>
                </DialogFooter>
              </ValidatedForm>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
