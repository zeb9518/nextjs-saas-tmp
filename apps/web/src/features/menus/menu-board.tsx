"use client";
import { useWorkspaceRequest } from "@/features/auth/active-account";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { RotateCcw } from "lucide-react";
import { pathFor } from "@/lib/routes";
import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  LayoutDashboard,
  Users,
  Shield,
  PanelsTopLeft,
  Settings,
  History,
  User,
  File,
  Folder,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FieldInput } from "@/components/validated-form";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
} from "@/components/ui/table";
import { Editor } from "@/components/manage";
import type { Menu } from "@/server/workspace";

const icons: Record<string, typeof File> = {
  overview: LayoutDashboard,
  members: Users,
  roles: Shield,
  menus: PanelsTopLeft,
  settings: Settings,
  logs: History,
  profile: User,
};
function SortableList({
  ids,
  move,
  children,
}: {
  ids: string[];
  move: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      id={useId()}
      accessibility={{ container: typeof document === "undefined" ? undefined : document.body }}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
function SortableRow({
  group = false,
  id,
  title,
  enabled,
  pending,
  children,
  className,
}: {
  id: string;
  group?: boolean;
  title: string;
  enabled: boolean;
  pending: boolean;
  children: (handle: ReactNode) => ReactNode;
  className: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !enabled || pending });
  const Row = group ? TableBody : TableRow;
  return (
    <Row
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition: isDragging ? "none" : transition,
      }}
      className={
        className +
        (isDragging ? " relative z-20 shadow-lg ring-1 ring-primary/30 [&_td]:bg-background" : "")
      }
    >
      {children(
        enabled ? (
          <Button
            ref={setActivatorNodeRef}
            type="button"
            variant="ghost"
            size="icon"
            disabled={pending}
            className="size-8 touch-none cursor-grab text-muted-foreground active:cursor-grabbing disabled:opacity-100"
            {...attributes}
            {...listeners}
            aria-label={"拖动" + title}
          >
            <GripVertical />
          </Button>
        ) : null,
      )}
    </Row>
  );
}
export function MenuBoard({
  items,
  team,
  editable,
}: {
  items: Menu[];
  team: number;
  editable: boolean;
}) {
  const send = useWorkspaceRequest();
  const router = useRouter();
  const [order, setOrder] = useState<{ source: Menu[]; rows: Menu[] } | null>(null);
  const rows = order?.source === items ? order.rows : items;
  const setRows = (next: Menu[]) => setOrder({ source: items, rows: next });
  const [pending, setPending] = useState(false);
  const sections = Array.from(new Set(rows.map((m) => m.section)));
  const groups = sections.map((section) => rows.filter((m) => m.section === section));
  async function save(next: Menu[]) {
    if (pending || !editable) return;
    const before = rows;
    setPending(true);
    setRows(next.map((m, i) => ({ ...m, position: (i + 1) * 10 })));
    const data = new FormData();
    data.set("team", String(team));
    data.set("op", "reorder");
    data.set("before", JSON.stringify(before.map((m) => [m.key, m.section, m.position])));
    next.forEach((m) => data.append("keys", m.key));
    try {
      const response = await send(data);
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      toast.success("菜单顺序已保存");
    } catch (error) {
      setRows(before);
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      router.refresh();
      setPending(false);
    }
  }

  const [closed, setClosed] = useState<string[]>([]);
  const allClosed = sections.every((name) => closed.includes(name));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-auto text-xs text-muted-foreground sm:text-sm">
          {sections.length} 个分组 · {rows.length} 个菜单
        </span>
        {editable && (
          <WorkForm
            team={team}
            op="resetMenus"
            confirmText="恢复默认菜单？"
            confirmDescription="当前团队的菜单名称、分组、顺序和显隐将恢复为初始设置。此操作无法撤销，角色权限不变。"
            confirmLabel="确认恢复"
          >
            <WorkSubmit disabled={pending} variant="outline" size="sm" className="max-sm:px-2">
              <RotateCcw className="hidden sm:block" />
              恢复默认设置
            </WorkSubmit>
          </WorkForm>
        )}
        <Button
          variant="outline"
          size="sm"
          className="max-sm:px-2"
          onClick={() => setClosed(allClosed ? [] : sections)}
        >
          {allClosed ? (
            <ChevronsUpDown className="hidden sm:block" />
          ) : (
            <ChevronsDownUp className="hidden sm:block" />
          )}
          {allClosed ? "全部展开" : "全部收起"}
        </Button>
      </div>
      <div className="overflow-hidden rounded-lg border" aria-busy={pending}>
        <SortableList ids={sections} move={(a, b) => save(arrayMove(groups, a, b).flat())}>
          <Table aria-label="菜单管理">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="ps-4">菜单名称</TableHead>
                <TableHead className="hidden md:table-cell">路由路径</TableHead>
                <TableHead className="w-16 sm:w-28">状态</TableHead>
                {editable && <TableHead className="w-16 pe-5 text-end sm:w-24">操作</TableHead>}
              </TableRow>
            </TableHeader>
            {groups.map((group, index) => {
              const name = sections[index],
                open = !closed.includes(name);
              return (
                <SortableRow
                  group
                  key={name}
                  id={name}
                  title={name + "分组"}
                  pending={pending}
                  enabled={editable && groups.length > 1}
                  className="border-b bg-background last:border-0"
                >
                  {(handle) => (
                    <>
                      <TableRow className="bg-muted/25">
                        <TableCell colSpan={editable ? 4 : 3} className="py-1.5">
                          <div className="flex items-center">
                            {handle}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="min-w-0 gap-2 px-1.5"
                              aria-expanded={open}
                              aria-label={(open ? "收起" : "展开") + name}
                              onClick={() =>
                                setClosed(
                                  open ? [...closed, name] : closed.filter((n) => n !== name),
                                )
                              }
                            >
                              <ChevronRight
                                className={"transition-transform " + (open ? "rotate-90" : "")}
                              />
                              <Folder className="text-muted-foreground" />
                              <span className="truncate">{name}</span>
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {group.length}
                              </span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {open && (
                        <SortableList
                          ids={group.map((m) => m.key)}
                          move={(a, b) =>
                            save(groups.flatMap((g, i) => (index === i ? arrayMove(g, a, b) : g)))
                          }
                        >
                          {group.map((m) => {
                            const Icon = icons[m.key] || File;
                            return (
                              <SortableRow
                                key={m.key}
                                id={m.key}
                                title={m.title}
                                pending={pending}
                                enabled={editable && group.length > 1}
                                className="bg-background"
                              >
                                {(grip) => (
                                  <>
                                    <TableCell className="py-2">
                                      <div className="flex items-center">
                                        {editable && (grip ?? <span className="size-8 shrink-0" />)}
                                        <span className="ms-3 me-2 h-4 w-3 shrink-0 -translate-y-1 rounded-es border-s border-b" />
                                        <Icon className="me-2 size-4 shrink-0 text-muted-foreground" />
                                        <span className="max-w-28 whitespace-normal break-all font-medium sm:max-w-56">
                                          {m.title}
                                        </span>
                                      </div>
                                    </TableCell>
                                    <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                                      {pathFor(m.key)}
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant={m.visible ? "secondary" : "outline"}>
                                        {m.visible ? "显示" : "隐藏"}
                                      </Badge>
                                    </TableCell>
                                    {editable && (
                                      <TableCell className="text-end">
                                        <Editor
                                          team={team}
                                          op="menu"
                                          title="编辑菜单"
                                          desc="隐藏入口不会撤销角色的页面权限。"
                                          save="保存"
                                          trigger={
                                            <Button
                                              disabled={pending}
                                              className="disabled:opacity-100"
                                              variant="ghost"
                                              size="sm"
                                            >
                                              编辑
                                            </Button>
                                          }
                                        >
                                          <input type="hidden" name="key" value={m.key} />
                                          <Label className="grid gap-2">
                                            菜单名称
                                            <FieldInput
                                              name="title"
                                              data-required="请输入菜单名称"
                                              required
                                              maxLength={64}
                                              defaultValue={m.title}
                                            />
                                          </Label>
                                          <Label className="grid gap-2">
                                            所属分组
                                            <FieldInput
                                              name="section"
                                              data-required="请输入所属分组"
                                              required
                                              maxLength={64}
                                              defaultValue={m.section}
                                            />
                                          </Label>
                                          <Label htmlFor="visible" className="justify-between">
                                            在侧栏显示
                                            <Switch
                                              id="visible"
                                              name="visible"
                                              defaultChecked={!!m.visible}
                                            />
                                          </Label>
                                        </Editor>
                                      </TableCell>
                                    )}
                                  </>
                                )}
                              </SortableRow>
                            );
                          })}
                        </SortableList>
                      )}
                    </>
                  )}
                </SortableRow>
              );
            })}
          </Table>
        </SortableList>
      </div>
    </div>
  );
}
