"use client";

import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Input } from "@/components/ui/input";
import { SelectTrigger } from "@/components/ui/select";

type Errors = Record<string, string>;
export type FormIssue = { error: string; field?: string };
const Feedback = createContext<{ errors: Errors; clear: (name: string) => void } | null>(null);

function validate(form: HTMLFormElement) {
  const errors: Errors = {};
  for (const field of Array.from(form.elements)) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) continue;
    const { name, value } = field;
    if (!name || !field.willValidate) continue;
    if (field instanceof HTMLSelectElement) {
      if (field.required && !value) errors[name] = "请选择角色";
      continue;
    }
    const password = name === "password" || name === "old";
    if (field.required && !(password ? value : value.trim())) {
      errors[name] = field.dataset.required || "请填写此项";
    } else if (
      (name === "user" || name === "login") &&
      !/^[A-Za-z0-9_.-]{1,64}$/.test(value.trim())
    ) {
      errors[name] = "账号只能包含字母、数字、点、下划线和短横线";
    } else if (name === "code" && field.inputMode === "numeric" && !/^\d{6}$/.test(value)) {
      errors[name] = "请输入 6 位数字验证码";
    } else if (
      name === "code" &&
      field.inputMode === "text" &&
      !/^(?:[a-f\d]{8}-){3}[a-f\d]{8}$/i.test(value.trim())
    ) {
      errors[name] = "请输入完整的一组恢复码，保留短横线";
    } else if (value.length < field.minLength && value.length) {
      errors[name] = `至少需要 ${field.minLength} 个字符`;
    } else if (field.maxLength >= 0 && value.length > field.maxLength) {
      errors[name] = `最多可输入 ${field.maxLength} 个字符`;
    } else if (!field.validity.valid) {
      errors[name] = "请检查输入格式";
    }
  }
  return errors;
}

export function ValidatedForm({
  save,
  children,
  className,
}: {
  save: (data: FormData) => Promise<FormIssue | void>;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  function show(next: Errors) {
    setErrors(next);
    const first = Object.keys(next)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      const field = ref.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(first)}"]`);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "nearest" });
    });
  }
  function clear(name: string) {
    setErrors((previous) => {
      if (!previous[name] && !previous.form) return previous;
      const next = { ...previous };
      delete next[name];
      delete next.form;
      return next;
    });
  }
  return (
    <form
      ref={ref}
      className={className}
      noValidate
      onSubmit={(event) => {
        const next = validate(event.currentTarget);
        if (Object.keys(next).length) event.preventDefault();
        show(next);
      }}
      onChange={(event) => {
        const target: EventTarget = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement)
          clear(target.name);
      }}
      onResetCapture={(event) => {
        // Keep values after a failed action, including selects with native reset listeners.
        event.preventDefault();
        event.stopPropagation();
      }}
      action={async (data) => {
        const issue = await save(data);
        if (issue) show({ [issue.field ?? "form"]: issue.error });
      }}
    >
      <Feedback value={{ errors, clear }}>{children}</Feedback>
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
    </form>
  );
}

function useField(name: string, describedBy?: string) {
  const id = useId();
  const message = useContext(Feedback)?.errors[name];
  const props = {
    "data-field": name,
    "aria-invalid": message ? true : undefined,
    "aria-describedby": message ? id : describedBy,
  };
  const hint = message && (
    <span
      role="alert"
      id={id}
      className="text-start text-[13px] font-normal leading-5 text-red-700 dark:text-red-400"
    >
      {message}
    </span>
  );
  return { props, hint };
}

export function FieldInput(props: ComponentProps<typeof Input> & { name: string }) {
  const field = useField(props.name, props["aria-describedby"]);
  return (
    <span className="grid min-w-0 flex-1 gap-1">
      <Input {...props} {...field.props} />
      {field.hint}
    </span>
  );
}

export function FieldSelectTrigger({
  name,
  ...props
}: ComponentProps<typeof SelectTrigger> & { name: string }) {
  const field = useField(name);
  return (
    <>
      <SelectTrigger {...props} {...field.props} />
      {field.hint}
    </>
  );
}

export function useClearField() {
  return useContext(Feedback)?.clear;
}
