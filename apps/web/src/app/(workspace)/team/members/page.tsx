import { UserPlus } from "lucide-react";
import { can, rows, guard, teamRoles } from "@/server/workspace";
import { Page, DataTable, Editor } from "@/components/manage";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TableRow, TableCell } from "@/components/ui/table";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
type Person = { id: number; login: string; name: string; role: number; roleName: string };
export default async function Members() {
  const title = "团队成员",
    c = await guard("members"),
    t = c.team;

  const members = rows<Person>(
    "SELECT u.id,u.name,u.login,m.role,r.name roleName FROM members m JOIN users u ON m.user=u.id LEFT JOIN roles r ON m.role=r.id AND m.team=r.team WHERE m.team=? ORDER BY m.role,u.id",
    t,
  );
  const pending = rows<Person>(
    "SELECT u.login,u.id,r.name roleName FROM invites i JOIN users u ON u.id=i.user JOIN roles r ON r.id=i.role AND r.team=i.team WHERE i.team=?",
    t,
  );
  const selectable = teamRoles(t).filter((r) =>
    JSON.parse(r.permissions).every((p: string) => can(c, p)),
  );
  const choose = (role?: number) => (
    <div className="grid gap-2">
      <Label htmlFor="member-role">角色</Label>
      <Select name="role" required defaultValue={role ? String(role) : undefined}>
        <SelectTrigger id="member-role" className="w-full">
          <SelectValue placeholder="选择角色" />
        </SelectTrigger>
        <SelectContent>
          {selectable.map((r) => (
            <SelectItem key={r.id} value={String(r.id)}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <Page
      title={title}
      desc="管理团队成员、邀请和角色。"
      action={
        can(c, "invite") && (
          <Editor
            team={t}
            op="invite"
            title="邀请成员"
            desc="对方可在个人中心接受邀请。"
            save="发送邀请"
            trigger={
              <Button>
                <UserPlus />
                邀请成员
              </Button>
            }
          >
            <Label className="grid gap-2">
              账号
              <Input placeholder="输入已注册的账号" name="login" required />
            </Label>
            {choose()}
          </Editor>
        )
      }
    >
      <DataTable headers={["成员", "账号", "角色", "状态", "操作"]}>
        {members.map((m) => {
          const edit = m.id !== c.owner && m.id !== c.id && selectable.some((r) => r.id === m.role);
          return (
            <TableRow key={m.id}>
              <TableCell className="font-medium">{m.name}</TableCell>
              <TableCell>{m.login}</TableCell>
              <TableCell>{m.roleName || "所有者"}</TableCell>
              <TableCell>
                <Badge variant="outline">已加入</Badge>
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-2">
                  {edit && can(c, "assign") && (
                    <Editor
                      team={t}
                      op="assign"
                      id={m.id}
                      title="分配角色"
                      desc={m.login}
                      save="保存"
                      trigger={
                        <Button variant="outline" size="sm">
                          分配角色
                        </Button>
                      }
                    >
                      {choose(m.role)}
                    </Editor>
                  )}
                  {edit && can(c, "remove") && (
                    <WorkForm
                      team={t}
                      op="remove"
                      id={m.id}
                      confirmDescription="移除后，该成员将无法访问此团队，当前团队会话也会失效。"
                      confirmLabel="确认移除"
                      confirmText={"确认移除 " + m.login + "？"}
                    >
                      <WorkSubmit size="sm" variant="ghost" className="text-destructive">
                        移除
                      </WorkSubmit>
                    </WorkForm>
                  )}
                  {(!edit || (!can(c, "assign") && !can(c, "remove"))) && "—"}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
        {pending.map((m) => (
          <TableRow key={m.id}>
            <TableCell>—</TableCell>
            <TableCell>{m.login}</TableCell>
            <TableCell>{m.roleName}</TableCell>
            <TableCell>
              <Badge variant="secondary">等待接受</Badge>
            </TableCell>
            <TableCell>—</TableCell>
          </TableRow>
        ))}
      </DataTable>
    </Page>
  );
}
