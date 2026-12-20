import Link from "next/link";
import { logout } from "@/app/auth";
import { ChevronsUpDown, LogOut, BadgeCheck, ShieldCheck } from "lucide-react";
import { Button } from "../ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export function NavUser({
  name,
  login,
  header = false,
}: {
  name: string;
  login: string;
  header?: boolean;
}) {
  const { isMobile } = useSidebar();
  const info = (
    <>
      <Avatar className="size-8 rounded-lg">
        <AvatarFallback className="rounded-lg">{name[0].toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-start text-sm leading-tight">
        <span className="truncate font-semibold">{name}</span>
        <span className="truncate text-xs">@{login}</span>
      </div>
    </>
  );
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {header ? (
          <Button aria-label="账户菜单" variant="ghost" className="relative size-8 rounded-full">
            <Avatar className="size-8">
              <AvatarFallback>{name[0].toUpperCase()}</AvatarFallback>
            </Avatar>
          </Button>
        ) : (
          <SidebarMenuButton
            size="lg"
            className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
          >
            {info}
            <ChevronsUpDown className="ms-auto size-4" />
          </SidebarMenuButton>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="min-w-56 rounded-lg"
        side={header || isMobile ? "bottom" : "right"}
        align="end"
        sideOffset={4}
      >
        <DropdownMenuLabel className="flex items-center gap-2 px-1 py-1.5 font-normal">
          {info}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <BadgeCheck />
            个人中心
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/profile?tab=security">
            <ShieldCheck />
            账号安全
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void logout()}>
          <LogOut />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return header ? (
    menu
  ) : (
    <SidebarMenu>
      <SidebarMenuItem>{menu}</SidebarMenuItem>
    </SidebarMenu>
  );
}
