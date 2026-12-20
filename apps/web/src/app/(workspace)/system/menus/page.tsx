import { Page } from "@/components/manage";
import { guard, menus, can } from "@/server/workspace";
import { MenuBoard } from "@/features/menus/menu-board";
export default async function MenuPage() {
  const c = await guard("menus");
  const items = await menus(c.team);
  return (
    <Page
      title="菜单管理"
      desc="拖动分组或组内菜单调整顺序，松开后自动保存。编辑菜单可调整所属分组。"
    >
      <MenuBoard key={c.team} items={items} team={c.team} editable={can(c, "menu")} />
    </Page>
  );
}
