import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { WorkForm, WorkSubmit } from "./work-form";
import { Main } from "./layout/main";
import { Table, TableHeader, TableRow, TableHead, TableBody } from "./ui/table";
import type { ReactNode } from "react";
export function Page({
  fixed = false,
  title,
  desc,
  action,
  children,
}: {
  fixed?: boolean;
  title: string;
  desc: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Main
      fixed={fixed}
      className={fixed ? "min-w-0" : "flex min-w-0 flex-1 flex-col gap-4 sm:gap-6"}
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
          <p className="text-muted-foreground">{desc}</p>
        </div>
        {action}
      </div>
      {children}
    </Main>
  );
}
export function DataTable({
  headers,
  children,
  className,
}: {
  className?: string;
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-md border">
      <Table className={className}>
        <TableHeader>
          <TableRow>
            {headers.map((h) => (
              <TableHead key={h} className="px-4 last:text-end">
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:px-4 [&_td]:py-3 [&_td:last-child]:text-end">
          {children}
        </TableBody>
      </Table>
    </div>
  );
}
export function Editor({
  title,
  desc,
  trigger,
  children,
  team,
  id,
  op,
  save,
}: {
  title: string;
  desc: string;
  trigger: ReactNode;
  children: ReactNode;
  team: number;
  id?: number;
  op: string;
  save?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>
        <WorkForm team={team} id={id} op={op} className="grid gap-5">
          {children}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {save ? "取消" : "关闭"}
              </Button>
            </DialogClose>
            {save && <WorkSubmit>{save}</WorkSubmit>}
          </DialogFooter>
        </WorkForm>
      </DialogContent>
    </Dialog>
  );
}
