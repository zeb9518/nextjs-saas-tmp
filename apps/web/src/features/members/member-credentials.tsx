"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Copy, Dices, Eye, EyeOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { FieldInput, FieldSelectTrigger, useClearField } from "@/components/validated-form";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { MemberIdentity, type MemberRef } from "./member-identity";

export type RoleOption = { id: number; name: string };

export function MemberRole({
  roles,
  current,
  disabled,
}: {
  roles: RoleOption[];
  current?: number;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="member-role">角色</Label>
      <Select
        name="role"
        required
        disabled={disabled}
        defaultValue={current ? String(current) : undefined}
      >
        <FieldSelectTrigger name="role" id="member-role" className="w-full">
          <SelectValue placeholder="选择角色" />
        </FieldSelectTrigger>
        <SelectContent>
          {roles.map((r) => (
            <SelectItem key={r.id} value={String(r.id)}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// 64 symbols give each character the same probability. Require all four classes.
function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%*?+";
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    const value = Array.from(bytes, (n) => alphabet[n & 63]).join("");
    if (
      /[A-Z]/.test(value) &&
      /[a-z]/.test(value) &&
      /\d/.test(value) &&
      /[^a-zA-Z0-9]/.test(value)
    )
      return value;
  }
}

async function copy(text: string, onCopied?: () => void) {
  try {
    await navigator.clipboard.writeText(text);
    if (onCopied) onCopied();
    else toast.success("已复制");
  } catch {
    toast.error("无法访问剪贴板，请手动复制。");
  }
}

function PasswordAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip delayDuration={350}>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-md text-muted-foreground hover:bg-background hover:text-foreground hover:shadow-xs focus-visible:ring-2 disabled:opacity-40"
          aria-label={label}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={5}>{label}</TooltipContent>
    </Tooltip>
  );
}

function PasswordInput({ reset }: { reset: boolean }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const clear = useClearField();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="grid min-w-0 gap-1.5 has-[[aria-invalid=true]]:[&>p]:hidden">
      <div className="flex items-center justify-between">
        <Label htmlFor="member-password">{reset ? "新密码" : "初始密码"}</Label>
        <Button
          size="sm"
          type="button"
          variant="secondary"
          className="h-7 gap-1.5 rounded-md text-xs has-[>svg]:px-2.5 [&_svg]:size-3.5"
          onClick={() => {
            setPassword(generatePassword());
            setCopied(false);
            clear?.("password");
            setVisible(true);
          }}
        >
          {password ? <RefreshCw /> : <Dices />}
          {password ? "重新生成" : "生成密码"}
        </Button>
      </div>
      <div className="relative">
        <FieldInput
          id="member-password"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          name="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setCopied(false);
            if (!e.target.value) setVisible(false);
          }}
          required
          minLength={12}
          maxLength={256}
          placeholder="请输入至少 12 个字符"
          data-required="请输入密码或点击「生成密码」"
          className="h-10 pe-20 font-mono placeholder:font-sans"
          spellCheck={false}
        />
        <div className="absolute end-1 top-1 flex items-center rounded-md bg-muted/75">
          <PasswordAction
            label={visible ? "隐藏密码" : "显示密码"}
            disabled={!password}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </PasswordAction>
          <span aria-hidden className="h-3.5 w-px bg-border" />
          <PasswordAction
            label={copied ? "已复制" : "复制密码"}
            disabled={!password}
            onClick={() => copy(password, () => setCopied(true))}
          >
            {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
          </PasswordAction>
        </div>
      </div>
      <p className="text-xs text-muted-foreground" role="status">
        {copied ? "密码已复制" : "随机密码为 20 位，含大小写字母、数字和符号。"}
      </p>
    </div>
  );
}

export function MemberCredentials({
  team,
  roles,
  member,
  close,
}: {
  team: number;
  roles: RoleOption[];
  member?: MemberRef;
  close: () => void;
}) {
  const router = useRouter();
  const [result, setResult] = useState<{ name: string; login: string; password: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  function finish() {
    close();
    if (result) router.refresh();
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !result && !saving) finish();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto p-4 sm:max-w-md sm:p-5"
        showCloseButton={!result && !saving}
      >
        {result ? (
          <>
            <DialogHeader className="text-start">
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-600" />
                {member ? "密码已重置" : "已添加成员"}
              </DialogTitle>
              <DialogDescription>
                关闭后无法再查看此密码。请通过安全渠道交给成员，并提醒对方登录后修改密码。
              </DialogDescription>
            </DialogHeader>
            <div className="grid min-w-0 gap-3 rounded-lg bg-muted p-4 text-sm">
              {result.name && result.name !== result.login && (
                <div className="grid gap-1">
                  <span className="text-muted-foreground">姓名</span>
                  <bdi className="break-all font-medium">{result.name}</bdi>
                </div>
              )}
              <div className="grid gap-1">
                <span className="text-muted-foreground">账号</span>
                <code className="select-all break-all">{result.login}</code>
              </div>
              <div className="grid gap-1">
                <span className="text-muted-foreground">密码</span>
                <code className="select-all break-all">{result.password}</code>
              </div>
            </div>
            <DialogFooter className="flex-row justify-end">
              <Button
                variant="outline"
                type="button"
                onClick={() => copy("账号：" + result.login + "\n密码：" + result.password)}
              >
                <Copy />
                复制账号和密码
              </Button>
              <Button type="button" onClick={finish}>
                完成
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="pe-4 text-start">
              <DialogTitle>{member ? "重置密码" : "添加成员"}</DialogTitle>
              <DialogDescription className="grid gap-2">
                {member ? (
                  <>
                    <MemberIdentity member={member} />
                    重置后，该成员已登录的设备将退出，二次验证保持不变。
                  </>
                ) : (
                  "创建本团队专用账号。已有个人账号请使用「邀请成员」。"
                )}
              </DialogDescription>
            </DialogHeader>
            <WorkForm
              team={team}
              id={member?.id}
              op={member ? "resetPassword" : "addMember"}
              className="grid gap-3"
              onSaving={setSaving}
              onSaved={(data) =>
                setResult({
                  name: member?.name ?? String(data.get("name") ?? "").trim(),
                  login: member?.login ?? String(data.get("login")).trim(),
                  password: String(data.get("password")),
                })
              }
            >
              <div inert={saving} className="grid min-w-0 gap-4">
                {member ? (
                  <input type="hidden" name="memberLogin" value={member.login} />
                ) : (
                  <>
                    <Label className="grid gap-2">
                      登录账号
                      <FieldInput
                        name="login"
                        required
                        data-required="请输入登录账号"
                        maxLength={64}
                        autoComplete="off"
                        placeholder="字母、数字、点、下划线或短横线"
                      />
                    </Label>
                    <Label className="grid gap-2">
                      姓名（选填）
                      <FieldInput name="name" maxLength={64} placeholder="默认使用登录账号" />
                    </Label>
                    <MemberRole roles={roles} />
                  </>
                )}
                <PasswordInput reset={!!member} />
                <DialogFooter className="flex-row justify-end">
                  <DialogClose asChild>
                    <Button type="button" variant="outline">
                      取消
                    </Button>
                  </DialogClose>
                  <WorkSubmit>{member ? "确认重置" : "创建成员"}</WorkSubmit>
                </DialogFooter>
              </div>
            </WorkForm>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
