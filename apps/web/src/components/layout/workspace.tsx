"use client";
import { AccountScope } from "@/features/auth/active-account";
import {
  LayoutDashboard,
  Users,
  Shield,
  PanelsTopLeft,
  Settings,
  History,
  User,
  File,
} from "lucide-react";
import { useLayout, LayoutProvider } from "@/context/layout-provider";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarRail,
  SidebarInset,
  SidebarProvider,
} from "../ui/sidebar";
import { NavGroup } from "./nav-group";
import { TeamSwitcher } from "./team-switcher";
import { NavUser } from "./nav-user";
import { Header } from "./header";
import { ThemeSwitch } from "../theme-switch";
import { ConfigDrawer } from "../config-drawer";
import { SavedNotice } from "../work-form";
import type { NavGroup as Group } from "@/types";

const icons: Record<string, typeof File> = {
  dashboard: LayoutDashboard,
  teams: Users,
  account: Shield,
  page: PanelsTopLeft,
  settings: Settings,
  clock: History,
  user: User,
};
type Props = {
  teams: { name: string; id: number }[];
  managed: boolean;
  teamId: number;
  role: string;
  accounts: { id: number; name: string; login: string }[];
  login: string;
  name: string;
  groups: Group[];
  defaultOpen: boolean;
  children: React.ReactNode;
};
function Shell({ teams, teamId, managed, role, accounts, login, name, groups, children }: Props) {
  const { collapsible, variant } = useLayout();
  return (
    <>
      <Sidebar collapsible={collapsible} variant={variant}>
        <SidebarHeader>
          <TeamSwitcher teams={teams} teamId={teamId} role={role} managed={managed} />
        </SidebarHeader>
        <SidebarContent>
          {groups.map((g) => (
            <NavGroup
              key={g.label}
              title={g.label}
              items={g.items.map((i) => ({
                title: i.title,
                url: i.url,
                icon: icons[i.icon || ""] || File,
              }))}
            />
          ))}
        </SidebarContent>
        <SidebarFooter>
          <NavUser accounts={accounts} name={name} login={login} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="@container/content min-w-0 has-data-[layout=fixed]:h-svh peer-data-[variant=inset]:has-data-[layout=fixed]:h-[calc(100svh-(var(--spacing)*4))]">
        <Header>
          <ThemeSwitch />
          <ConfigDrawer />
          <NavUser accounts={accounts} name={name} login={login} header />
        </Header>
        {children}
      </SidebarInset>
      <SavedNotice />
    </>
  );
}
export function Workspace(props: Props) {
  return (
    <AccountScope login={props.login}>
      <LayoutProvider>
        <SidebarProvider defaultOpen={props.defaultOpen}>
          <Shell {...props} />
        </SidebarProvider>
      </LayoutProvider>
    </AccountScope>
  );
}
