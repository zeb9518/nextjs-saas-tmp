"use client";
import { useState, type ReactNode } from "react";
import { ArrowDownAZ, ArrowUpAZ, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

type RoleCard = { id: number; name: string; hasActions: boolean; card: ReactNode };

export function RoleGrid({ items }: { items: RoleCard[] }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("default");
  const visible = items
    .filter(
      (item) =>
        item.name.toLowerCase().includes(search.trim().toLowerCase()) &&
        (type === "all" || item.hasActions === (type === "actions")),
    )
    .sort((a, b) =>
      sort === "default"
        ? 0
        : (sort === "asc" ? 1 : -1) * a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
    );
  return (
    <>
      <div className="my-4 flex items-end justify-between sm:my-0 sm:items-center">
        <div className="flex flex-col gap-4 sm:my-4 sm:flex-row">
          <Input
            aria-label="搜索角色"
            placeholder="筛选角色…"
            className="h-9 w-40 lg:w-62.5"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="权限类型" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部角色</SelectItem>
              <SelectItem value="actions">有操作权限</SelectItem>
              <SelectItem value="read">无操作权限</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger aria-label="排序" className="w-16">
            <SelectValue>
              <SlidersHorizontal size={18} />
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="default">默认排序</SelectItem>
            <SelectItem value="asc">
              <ArrowUpAZ />
              名称升序
            </SelectItem>
            <SelectItem value="desc">
              <ArrowDownAZ />
              名称降序
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Separator className="shadow-sm" />
      <ul className="faded-bottom no-scrollbar grid gap-4 overflow-auto pt-4 pb-16 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((i) => i.card)}
        {!visible.length && (
          <li className="col-span-full py-10 text-center text-sm text-muted-foreground">
            没有匹配的角色
          </li>
        )}
      </ul>
    </>
  );
}
