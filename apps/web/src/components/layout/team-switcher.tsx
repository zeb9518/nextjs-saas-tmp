import { useWorkspaceRequest } from "@/features/auth/active-account";
import * as React from "react";
import { ChevronsUpDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

import Link from "next/link";
import { Command, Check } from "lucide-react";
import { toast } from "sonner";
export function TeamSwitcher({
  teams,
  teamId,
  role,
  managed,
}: {
  teams: { id: number; name: string }[];
  teamId: number;
  role: string;
  managed: boolean;
}) {
  const send = useWorkspaceRequest();
  const { isMobile } = useSidebar();
  const activeTeam = teams.find((t) => t.id === teamId)!;
  async function change(id: number) {
    const body = new FormData();
    body.set("team", String(teamId));
    body.set("id", String(id));
    body.set("op", "switch");
    try {
      const res = await send(body);
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error);
        return;
      }
      location.assign(result.redirect);
    } catch {
      toast.error("无法切换团队，请刷新后重试");
    }
  }
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label="切换团队"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <Command className="size-4" />
              </div>
              <div className="grid flex-1 text-start text-sm leading-tight">
                <span className="truncate font-semibold">{activeTeam.name}</span>
                <span className="truncate text-xs">{role}</span>
              </div>
              <ChevronsUpDown className="ms-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              我的团队
            </DropdownMenuLabel>
            {teams.map((team) => (
              <DropdownMenuItem key={team.id} onClick={() => change(team.id)} className="gap-2 p-2">
                <div className="flex size-6 items-center justify-center rounded-sm border">
                  <Command className="size-4 shrink-0" />
                </div>
                {team.name}
                {team.id === teamId && (
                  <DropdownMenuShortcut>
                    <Check size={14} />
                  </DropdownMenuShortcut>
                )}
              </DropdownMenuItem>
            ))}
            {!managed && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link className="gap-2 p-2" href="/profile?tab=teams">
                    <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                      <Plus className="size-4" />
                    </div>
                    <div className="font-medium text-muted-foreground">创建团队</div>
                  </Link>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
