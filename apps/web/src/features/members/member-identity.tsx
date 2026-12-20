import { Badge } from "@/components/ui/badge";

export type MemberRef = { id: number; login: string; name: string };

export function MemberIdentity({
  member,
  self,
  managed,
  stacked,
}: {
  member: Pick<MemberRef, "name" | "login">;
  self?: boolean;
  managed?: boolean;
  stacked?: boolean;
}) {
  const name = member.name.trim() || member.login;
  const details = [name !== member.login && "@" + member.login, managed && "团队账号"]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className={stacked ? "grid gap-0.5" : "flex flex-wrap items-baseline gap-x-2"}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-medium text-foreground">
        <bdi className="break-all">{name}</bdi>
        {self && <Badge variant="secondary">我</Badge>}
      </span>
      {details && (
        <span className="break-all text-xs font-normal text-muted-foreground">{details}</span>
      )}
    </span>
  );
}
