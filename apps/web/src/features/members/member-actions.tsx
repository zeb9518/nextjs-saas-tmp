"use client";

import { useState } from "react";
import {
  Ban,
  Ellipsis,
  KeyRound,
  Pencil,
  ShieldOff,
  UserCheck,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FieldInput } from "@/components/validated-form";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { MemberCredentials, MemberRole, type RoleOption } from "./member-credentials";
import { MemberIdentity, type MemberRef } from "./member-identity";

type TeamProps = { team: number; roles: RoleOption[] };
export function AddMember({ team, roles }: TeamProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} className="max-sm:px-2.5 max-sm:text-xs">
        <UserPlus className="hidden sm:block" />
        添加成员
      </Button>
      {open && <MemberCredentials team={team} roles={roles} close={() => setOpen(false)} />}
    </>
  );
}

type Operation = "editMember" | "resetPassword" | "unbindAuthenticator" | "memberStatus" | "remove";
export function MemberActions({
  member,
  team,
  roles,
  allowed,
}: TeamProps & {
  member: MemberRef & { role: number; disabled: boolean; managed: boolean };
  allowed: Record<Operation | "assign", boolean>;
}) {
  const [operation, setOperation] = useState<Operation | null>(null);
  const close = () => setOperation(null);
  const status = member.disabled ? "启用" : "禁用";
  const items = [
    { key: "editMember", label: "编辑", icon: Pencil },
    { key: "resetPassword", label: "重置密码", icon: KeyRound },
    { key: "unbindAuthenticator", label: "解绑验证器", icon: ShieldOff },
    { key: "memberStatus", label: status, icon: member.disabled ? UserCheck : Ban },
    { key: "remove", label: "移除", icon: UserMinus },
  ] as const;
  const actions = items.filter(
    ({ key }) => allowed[key] || (key === "editMember" && allowed.assign),
  );
  if (!actions.length) return <>—</>;
  const confirmations = {
    unbindAuthenticator: {
      title: "解绑 Google Authenticator？",
      description:
        "解绑后，该成员的所有设备会退出登录，原动态验证码和恢复码将失效。重新绑定前，只需密码即可登录。",
      submit: "确认解绑",
      destructive: true,
    },
    remove: {
      title: "移除成员？",
      description: member.managed
        ? "移除会永久删除此团队专用账号和验证器绑定。若只需暂时停止访问，请选择禁用。"
        : "对方将退出当前团队，其他团队和个人账号不受影响。",
      submit: member.managed ? "确认删除账号" : "确认移除",
      destructive: true,
    },
    memberStatus: {
      title: `${status}成员？`,
      description: member.disabled
        ? "启用后，成员可以按原有角色重新访问本团队。"
        : "成员会立即退出本团队，重新启用前无法访问。角色和验证器绑定将保留。",
      submit: "确认" + status,
      destructive: !member.disabled,
    },
  };
  const confirmation =
    operation === "unbindAuthenticator" || operation === "remove" || operation === "memberStatus"
      ? confirmations[operation]
      : null;
  return (
    <>
      <div className="hidden justify-end gap-1 @4xl/content:flex">
        {actions.map(({ key, label }) => (
          <Button
            key={key}
            size="sm"
            variant="ghost"
            onClick={() => setOperation(key)}
            className={key === "remove" ? "px-2 text-destructive hover:text-destructive" : "px-2"}
          >
            {label}
          </Button>
        ))}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            className="size-8 @4xl/content:hidden"
            variant="outline"
            size="icon"
            aria-label={member.login + " 的成员操作"}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-56">
          <DropdownMenuLabel>
            <MemberIdentity member={member} stacked />
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {actions.map(({ key, label, icon: Icon }) => (
            <DropdownMenuItem
              key={key}
              variant={key === "remove" ? "destructive" : "default"}
              onSelect={() => setOperation(key)}
            >
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {operation === "resetPassword" && (
        <MemberCredentials team={team} roles={roles} member={member} close={close} />
      )}
      {operation === "editMember" && (
        <Dialog open onOpenChange={close}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
            <DialogHeader className="text-start">
              <DialogTitle>编辑成员</DialogTitle>
              <DialogDescription className="break-all">登录账号 @{member.login}</DialogDescription>
            </DialogHeader>
            <WorkForm
              onSuccess={close}
              team={team}
              id={member.id}
              op={allowed.editMember ? "editMember" : "assign"}
              className="grid gap-4"
            >
              <input type="hidden" name="memberLogin" value={member.login} />
              <div className="grid gap-2">
                <input type="hidden" name="originalName" value={member.name} />
                <input type="hidden" name="originalRole" value={member.role} />
                <Label htmlFor="member-name">姓名</Label>
                <FieldInput
                  id="member-name"
                  name="name"
                  defaultValue={member.name}
                  disabled={!allowed.editMember}
                  required
                  maxLength={64}
                  autoComplete="off"
                  data-required="请输入成员姓名"
                  aria-describedby={member.managed ? undefined : "team-name-hint"}
                />
                {!member.managed && (
                  <p id="team-name-hint" className="text-xs text-muted-foreground">
                    此姓名仅在当前团队显示，不影响对方的个人资料。
                  </p>
                )}
              </div>
              <MemberRole roles={roles} current={member.role} disabled={!allowed.assign} />
              <DialogFooter className="flex-row justify-end">
                <DialogClose asChild>
                  <Button type="button" variant="outline">
                    取消
                  </Button>
                </DialogClose>
                <WorkSubmit>保存</WorkSubmit>
              </DialogFooter>
            </WorkForm>
          </DialogContent>
        </Dialog>
      )}
      {operation && confirmation && (
        <AlertDialog open onOpenChange={close}>
          <AlertDialogContent className="sm:max-w-md">
            <AlertDialogHeader className="text-start">
              <AlertDialogTitle className="break-all">{confirmation.title}</AlertDialogTitle>
              <AlertDialogDescription className="grid gap-2">
                <MemberIdentity member={member} />
                {confirmation.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <WorkForm
              onSuccess={close}
              team={team}
              id={member.id}
              op={operation}
              className="grid gap-3"
            >
              <input type="hidden" name="memberLogin" value={member.login} />
              {operation === "remove" && member.managed && (
                <input type="hidden" name="deleteAccount" value="yes" />
              )}
              {operation === "memberStatus" && (
                <input type="hidden" name="disabled" value={member.disabled ? "0" : "1"} />
              )}
              <AlertDialogFooter className="flex-row justify-end">
                <AlertDialogCancel type="button">取消</AlertDialogCancel>
                <WorkSubmit variant={confirmation.destructive ? "destructive" : "default"}>
                  {confirmation.submit}
                </WorkSubmit>
              </AlertDialogFooter>
            </WorkForm>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
