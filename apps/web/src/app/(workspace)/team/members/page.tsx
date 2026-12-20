import { MailPlus, ShieldCheck, ShieldOff } from "lucide-react";
import { can, guard, teamRoles } from "@/server/workspace";
import { Page, DataTable, Editor } from "@/components/manage";
import { Button } from "@/components/ui/button";
import { FieldInput } from "@/components/validated-form";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TableRow, TableCell } from "@/components/ui/table";
import { AddMember, MemberActions } from "@/features/members/member-actions";
import { MemberRole } from "@/features/members/member-credentials";
import { MemberIdentity } from "@/features/members/member-identity";

import { Pagination, SearchForm } from "@/components/list-controls";
import { memberPage, type SearchParams } from "@/server/lists";
function AuthenticatorStatus({ bound, compact = false }: { bound: boolean; compact?: boolean }) {
  const Icon = bound ? ShieldCheck : ShieldOff;
  return (
    <span
      title="Google Authenticator"
      className={`flex items-center gap-1.5 ${compact ? "mt-1 text-xs @2xl/content:hidden" : ""} ${bound ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {compact && "验证器"}
      {bound ? "已绑定" : "未绑定"}
    </span>
  );
}

export default async function Members({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const c = await guard("members"),
    team = c.team;
  const [data, options] = await Promise.all([
    memberPage(team, await searchParams),
    teamRoles(team, false),
  ]);
  const { members, pending } = data;
  const roles = options
    .filter((r) => r.permissions.every((p) => can(c, p)))
    .map(({ id, name }) => ({ id, name }));
  const allowedRoles = new Set(roles.map((r) => r.id));
  return (
    <Page
      title="团队成员"
      desc="管理团队账号、成员角色与访问状态。"
      action={
        <div className="flex items-center gap-2">
          {can(c, "invite") && (
            <Editor
              team={team}
              op="invite"
              title="邀请成员"
              desc="已有个人账号的用户可在个人中心接受邀请。"
              save="发送邀请"
              trigger={
                <Button variant="outline" className="max-sm:px-2.5 max-sm:text-xs">
                  <MailPlus className="hidden sm:block" />
                  邀请成员
                </Button>
              }
            >
              <Label className="grid gap-2">
                账号
                <FieldInput
                  placeholder="输入已注册的账号"
                  name="login"
                  data-required="请输入已注册的账号"
                  maxLength={64}
                  required
                />
              </Label>
              <MemberRole roles={roles} />
            </Editor>
          )}
          {can(c, "addMember") && <AddMember team={team} roles={roles} />}
        </div>
      }
    >
      <SearchForm members q={data.q} size={data.size} />
      <DataTable
        headers={["姓名 / 账号", "角色", "状态", "Google Authenticator", "操作"]}
        className="@max-2xl/content:table-fixed @max-2xl/content:[&_th:first-child]:w-[38%] @max-2xl/content:[&_th:last-child]:w-14 @max-2xl/content:[&_th:nth-child(3)]:w-20 @max-2xl/content:[&_th:nth-child(4)]:hidden"
      >
        {members.map((m) => {
          const edit =
            m.id !== c.owner && m.id !== c.id && m.role !== null && allowedRoles.has(m.role);
          return (
            <TableRow key={m.id}>
              <TableCell className="max-w-64 whitespace-normal">
                <MemberIdentity member={m} self={m.id === c.id} managed={!!m.managed} stacked />
                <AuthenticatorStatus bound={!!m.bound} compact />
              </TableCell>
              <TableCell className="max-w-48 break-all whitespace-normal">
                {m.roleName || "所有者"}
              </TableCell>
              <TableCell>
                <Badge
                  variant="outline"
                  className={
                    m.disabled
                      ? "bg-muted text-muted-foreground"
                      : "border-emerald-600/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  }
                >
                  {m.disabled ? "已禁用" : "已启用"}
                </Badge>
              </TableCell>
              <TableCell className="hidden @2xl/content:table-cell">
                <AuthenticatorStatus bound={!!m.bound} />
              </TableCell>
              <TableCell>
                {edit && m.role !== null ? (
                  <MemberActions
                    team={team}
                    roles={roles}
                    member={{
                      id: m.id,
                      name: m.name,
                      login: m.login,
                      role: m.role,
                      disabled: !!m.disabled,
                      managed: !!m.managed,
                    }}
                    allowed={{
                      editMember: can(c, "editMember"),
                      assign: can(c, "assign"),
                      resetPassword: !!m.managed && can(c, "resetPassword"),
                      unbindAuthenticator:
                        !!m.managed && !!m.bound && can(c, "unbindAuthenticator"),
                      memberStatus: can(c, "memberStatus"),
                      remove: can(c, "remove"),
                    }}
                  />
                ) : (
                  "—"
                )}
              </TableCell>
            </TableRow>
          );
        })}
        {pending.map((m) => (
          <TableRow key={m.id}>
            <TableCell className="max-w-64 whitespace-normal">
              <MemberIdentity member={m} stacked />
            </TableCell>
            <TableCell className="max-w-48 break-all whitespace-normal">{m.roleName}</TableCell>
            <TableCell>
              <Badge variant="secondary">等待接受</Badge>
            </TableCell>
            <TableCell className="hidden @2xl/content:table-cell">—</TableCell>
            <TableCell>—</TableCell>
          </TableRow>
        ))}
        {!data.total && (
          <TableRow>
            <TableCell colSpan={5} className="h-24 text-muted-foreground">
              <div className="text-center">未找到匹配的成员</div>
            </TableCell>
          </TableRow>
        )}
      </DataTable>
      <Pagination {...data} />
    </Page>
  );
}
