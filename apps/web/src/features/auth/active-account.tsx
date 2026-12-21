"use client";

import { createContext, useContext, useEffect } from "react";

const ActiveAccount = createContext<string | null>(null);

export function AccountScope({
  login,
  children,
}: {
  login: string | null;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("next-emp-account");
    channel.onmessage = ({ data }) => {
      if (data !== login) window.location.reload();
    };
    channel.postMessage(login);
    return () => channel.close();
  }, [login]);
  return <ActiveAccount value={login}>{children}</ActiveAccount>;
}

// A tab may still have the previous account's form open during a switch.
export function useWorkspaceRequest() {
  const login = useContext(ActiveAccount);
  return (body: FormData) => {
    if (!login) throw new Error("缺少当前账号");
    body.set("expectedLogin", login);
    return fetch("/api/workspace", { method: "POST", body });
  };
}
