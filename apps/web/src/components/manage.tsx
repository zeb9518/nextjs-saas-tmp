import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { FormDialog, WorkForm, WorkSubmit } from "./work-form";
import { Main, PageHeading } from "./layout/main";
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
      className={
        fixed
          ? "min-w-0"
          : "flex min-w-0 flex-1 flex-col gap-3 lg:gap-6 [@media(max-height:760px)]:gap-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeading title={title} desc={desc} />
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
              <TableHead key={h} className="px-2 last:text-end sm:px-4">
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:px-2 sm:[&_td]:px-4 [&_td]:py-3 [&_td:last-child]:text-end">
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
    <FormDialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto max-sm:p-4">
        <DialogHeader className="text-start">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>
        <WorkForm team={team} id={id} op={op} className="grid gap-4 sm:gap-5">
          {children}
          <DialogFooter className="flex-row justify-end">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {save ? "取消" : "关闭"}
              </Button>
            </DialogClose>
            {save && <WorkSubmit>{save}</WorkSubmit>}
          </DialogFooter>
        </WorkForm>
      </DialogContent>
    </FormDialog>
  );
}
