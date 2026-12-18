import { guard, navigation, teams } from "@/server/workspace";
import { cookies } from "next/headers";
import { Workspace } from "@/components/layout/workspace";
export const metadata = { robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const c = await guard();
  return (
    <Workspace
      teams={teams(c.id)}
      teamId={c.team}
      role={c.roleName}
      login={c.login}
      name={c.name}
      groups={navigation(c)}
      defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"}
    >
      {children}
    </Workspace>
  );
}
