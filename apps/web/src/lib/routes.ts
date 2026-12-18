export const routes = {
  overview: "/dashboard",
  members: "/team/members",
  roles: "/team/roles",
  settings: "/team/settings",
  menus: "/system/menus",
  logs: "/system/logs",
  profile: "/profile",
} as const;
export function pathFor(key: string) {
  if (!Object.hasOwn(routes, key)) throw new Error("未注册的菜单路径 " + key);
  return routes[key as keyof typeof routes];
}
