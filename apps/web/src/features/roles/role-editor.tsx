"use client";
import { useState, type ReactNode } from "react";
import { ShieldCheck, ChevronRight, Folder, FolderOpen } from "lucide-react";
import {
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldInput } from "@/components/validated-form";
import { FormDialog, WorkForm, WorkSubmit } from "@/components/work-form";

type Permission = { key: string; label: string; allowed: boolean };
type PagePermission = Permission & { group: string; actions: Permission[] };
type Props = {
  team: number;
  role?: { id: number; name: string; builtin: boolean; count: number };
  editable: boolean;
  pages: PagePermission[];
  selected: string[];
};

export function RoleEditor({ trigger, ...props }: Props & { trigger: ReactNode }) {
  return (
    <FormDialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-xl">
        <RoleForm {...props} />
      </DialogContent>
    </FormDialog>
  );
}

function RoleForm({ team, role, editable, pages, selected }: Props) {
  const [checked, setChecked] = useState(() => new Set(selected));
  const groups = Array.from(new Set(pages.map((p) => p.group)));
  const branches = pages.filter((p) => p.actions.length > 0).map((p) => p.key);
  const [closed, setClosed] = useState(() => branches.filter((key) => key !== "members"));
  const fullyOpen = closed.length === 0;
  function disclosure(key: string, label: string) {
    const open = !closed.includes(key);
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 text-muted-foreground"
        aria-expanded={open}
        aria-label={(open ? "收起" : "展开") + label}
        onClick={() => setClosed(open ? [...closed, key] : closed.filter((k) => k !== key))}
      >
        <ChevronRight
          className={"transition-transform rtl:-scale-x-100 " + (open ? "rotate-90" : "")}
        />
      </Button>
    );
  }
  const pageCount = pages.filter((p) => checked.has(p.key)).length;
  const actionCount = pages.flatMap((p) => p.actions).filter((a) => checked.has(a.key)).length;
  function toggle(keys: string[], on: boolean) {
    setChecked((prev) => {
      const next = new Set(prev);
      for (const key of keys)
        if (on) next.add(key);
        else next.delete(key);
      return next;
    });
  }
  function choice(item: Permission, page: PagePermission) {
    const child = item.key !== page.key;
    const disabled =
      !editable || !item.allowed || (child && !page.allowed && !checked.has(item.key));
    return (
      <Label
        key={item.key}
        htmlFor={"grant-" + item.key}
        className={
          "gap-2 py-1 " +
          (disabled ? "text-muted-foreground" : "cursor-pointer") +
          (child ? " font-normal" : "")
        }
      >
        <Checkbox
          className="rounded-[5px]"
          id={"grant-" + item.key}
          checked={checked.has(item.key)}
          disabled={disabled}
          onCheckedChange={(on) =>
            toggle(
              child
                ? on
                  ? [page.key, item.key]
                  : [item.key]
                : on
                  ? [page.key]
                  : [page.key, ...page.actions.map((a) => a.key)],
              on === true,
            )
          }
        />
        {item.label}
      </Label>
    );
  }
  return (
    <>
      <DialogHeader className="shrink-0 flex-row items-center gap-3 border-b px-4 py-3 pe-10 text-start sm:px-6 sm:py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">
          <ShieldCheck className="size-5" />
        </span>
        <div className="space-y-1">
          <DialogTitle className="leading-6">
            {role ? (editable ? "编辑角色权限" : "查看角色权限") : "创建角色"}
          </DialogTitle>
          <DialogDescription className="max-sm:sr-only">
            {!editable
              ? "当前角色权限仅供查看。"
              : role
                ? role.count
                  ? "保存后将应用到此角色的 " + role.count + " 位成员。"
                  : "当前没有成员使用此角色。"
                : "为新角色设置页面访问和操作权限。"}
          </DialogDescription>
        </div>
      </DialogHeader>
      <WorkForm
        team={team}
        id={role?.id}
        op="role"
        className="flex min-h-0 flex-col [&>[role=alert]]:px-5 [&>[role=alert]]:pb-3"
      >
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <Label htmlFor="role-name" className="shrink-0">
              角色名称
            </Label>
            <FieldInput
              id="role-name"
              tabIndex={role?.builtin || !editable ? -1 : undefined}
              name="name"
              data-required="请输入角色名称"
              placeholder="请输入角色名称"
              defaultValue={role?.name}
              required
              maxLength={64}
              readOnly={!editable || role?.builtin}
              className="min-w-0 read-only:bg-muted/50"
            />
            {role?.builtin && <Badge variant="secondary">内置</Badge>}
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h3 className="text-sm font-semibold">权限配置</h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ms-auto h-7 px-2 text-xs text-muted-foreground"
                onClick={() => setClosed(fullyOpen ? [...groups, ...branches] : [])}
              >
                {fullyOpen ? "全部收起" : "全部展开"}
              </Button>
              <span
                aria-live="polite"
                className="order-last w-full text-xs tabular-nums text-muted-foreground sm:order-none sm:w-auto"
              >
                已选 {pageCount} 个页面 · {actionCount} 项操作
              </span>
            </div>
            <div className="overflow-hidden rounded-lg border">
              <ul aria-label="权限树" className="divide-y">
                {groups.map((group) => {
                  const rows = pages.filter((p) => p.group === group);
                  const keys = rows
                    .filter((p) => p.allowed)
                    .flatMap((p) => [
                      p.key,
                      ...p.actions.filter((a) => a.allowed).map((a) => a.key),
                    ]);
                  const all = keys.length > 0 && keys.every((k) => checked.has(k));
                  const open = !closed.includes(group);
                  const Icon = open ? FolderOpen : Folder;
                  return (
                    <li key={group}>
                      <div className="flex min-h-10 items-center gap-1 bg-muted/50 px-2">
                        {disclosure(group, group)}
                        <Icon className="size-4 text-muted-foreground" />
                        <h4 className="ms-1 me-auto text-sm font-semibold">{group}</h4>
                        {editable && keys.length > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground"
                            aria-label={(all ? "清空" : "全选") + group}
                            onClick={() => toggle(keys, !all)}
                          >
                            {all ? "清空" : "全选"}
                          </Button>
                        )}
                      </div>
                      {open && (
                        <ul aria-label={group} className="ms-[21px] my-1 border-s">
                          {rows.map((page) => {
                            const expandable = page.actions.length > 0;
                            const expanded = !closed.includes(page.key);
                            return (
                              <li key={page.key}>
                                <div className="flex min-h-9 items-center pe-4 hover:bg-muted/30">
                                  <span className="w-3 border-t" />
                                  {expandable ? (
                                    disclosure(page.key, page.label)
                                  ) : (
                                    <span className="w-7" />
                                  )}
                                  {choice(page, page)}
                                  {expandable && (
                                    <span className="ms-auto text-xs tabular-nums text-muted-foreground">
                                      {page.actions.filter((a) => checked.has(a.key)).length} /{" "}
                                      {page.actions.length} 项操作
                                    </span>
                                  )}
                                </div>
                                {expandable && expanded && (
                                  <ul
                                    aria-label={page.label + "操作"}
                                    className="ms-[25px] border-s"
                                  >
                                    {page.actions.map((action) => (
                                      <li
                                        key={action.key}
                                        className="flex min-h-8 items-center hover:bg-muted/30"
                                      >
                                        <span className="me-2 w-8 border-t" />
                                        {choice(action, page)}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {editable
                ? "勾选操作会同时开启页面访问，取消页面会清除关联操作。"
                : "操作权限需要对应的页面访问权。"}
              个人中心始终可用。
            </p>
          </div>
          <div className="hidden">
            {Array.from(checked).map((key) => (
              <input key={key} type="hidden" name="permissions" value={key} />
            ))}
          </div>
        </div>
        <DialogFooter className="shrink-0 flex-row justify-end border-t bg-muted/20 px-5 py-3 sm:px-6">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {editable ? "取消" : "关闭"}
            </Button>
          </DialogClose>
          {editable && <WorkSubmit>{role ? "保存权限" : "创建角色"}</WorkSubmit>}
        </DialogFooter>
      </WorkForm>
    </>
  );
}
