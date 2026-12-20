import { Badge } from "@/components/ui/badge";
import { Plus, Shield, ShieldCheck, Users, ScanEye } from "lucide-react";
import { actions, can, pages, required, guard, teamRoles } from "@/server/workspace";
import { Page } from "@/components/manage";
import { Button } from "@/components/ui/button";
import { RoleEditor } from "@/features/roles/role-editor";
import { RoleGrid } from "@/features/roles/role-grid";
export default async function Roles() {
  const title = "角色管理",
    c = await guard("roles"),
    t = c.team;

  const permissionsByPage = pages
    .filter(([key]) => key !== "profile")
    .map(([key, label, group]) => ({
      key,
      label,
      group,
      allowed: can(c, key),
      actions: Object.entries(actions)
        .filter(([op]) => required[op] === key)
        .map(([key, label]) => ({ key, label, allowed: can(c, key) })),
    }));
  const editor = (r?: Awaited<ReturnType<typeof teamRoles>>[number], selected: string[] = []) => {
    const editable = can(c, "role") && r?.id !== c.role && selected.every((p) => can(c, p));
    return (
      <RoleEditor
        team={t}
        role={r && { id: r.id, name: r.name, builtin: !!r.kind, count: r.count }}
        pages={permissionsByPage}
        selected={selected}
        editable={editable}
        trigger={
          r ? (
            <Button variant="outline" size="sm">
              {editable ? "编辑权限" : "查看权限"}
            </Button>
          ) : (
            <Button>
              <Plus />
              新建角色
            </Button>
          )
        }
      />
    );
  };
  return (
    <Page
      fixed
      title={title}
      desc="为团队角色分配页面访问权和操作权限。"
      action={can(c, "role") && editor()}
    >
      <RoleGrid
        items={(await teamRoles(t)).map((r) => {
          const permissions: string[] = r.permissions;
          const Icon =
            r.kind === "admin"
              ? ShieldCheck
              : r.kind === "member"
                ? Users
                : r.kind === "audit"
                  ? ScanEye
                  : Shield;
          return {
            id: r.id,
            name: r.name,
            hasActions: permissions.some((p) => !!actions[p]),
            card: (
              <li key={r.id} className="rounded-lg border p-4 hover:shadow-md">
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex size-10 items-center justify-center rounded-lg bg-muted p-2">
                    <Icon className="size-5" />
                  </div>
                  {editor(r, permissions)}
                </div>
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="break-all font-semibold">{r.name}</h2>
                  <Badge variant={r.kind ? "secondary" : "outline"}>
                    {r.kind ? "内置" : "自定义"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {r.count} 位成员 · {permissions.filter((p) => !actions[p]).length} 个页面 ·{" "}
                  {permissions.filter((p) => actions[p]).length} 项操作
                </p>
              </li>
            ),
          };
        })}
      />
    </Page>
  );
}
