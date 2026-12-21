const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");
const { testIntro, testAuthenticator } = require("./authenticator-test.cjs");
const port = 3311;
const host = "http://127.0.0.1:" + port;
const seed = Date.now(),
  password = "Test-" + seed;
async function expectFieldError(page, name) {
  const field = page.locator(`[data-field="${name}"][aria-invalid=true]`);
  await field.waitFor();
  assert(
    await field.evaluate((el) => {
      const hint = document.getElementById(el.getAttribute("aria-describedby"));
      return hint?.getAttribute("role") === "alert" && hint.innerText.length > 0;
    }),
  );
}
async function api(p, op, team, fields = {}, expected = 200) {
  const [status, body] = await p.evaluate(
    async ({ op, team, fields }) => {
      let data = new FormData();
      data.append("op", op);
      data.append("team", team);
      for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) data.append(k, x);
      const res = await fetch("/api/workspace", { method: "POST", body: data });
      return [res.status, await res.text()];
    },
    { op, team, fields },
  );
  assert.equal(status, expected, op + " " + body);
  console.log(op, status);
}
async function signup(b, name) {
  const p = await b.newPage();
  p.setDefaultTimeout(4000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto(host + "/?register=1");
  if (name === "owner") {
    await p.fill("[name=user]", "invalid username");
    await p.fill("[name=password]", "short");
    await p.click("button[type=submit]");
    await expectFieldError(p, "user");
    await expectFieldError(p, "password");
  }
  await p.fill("[name=user]", name + seed);
  await p.fill("[name=password]", password);
  assert.equal(await p.locator("[aria-invalid=true]").count(), 0);
  await p.click("button[type=submit]");
  await p.waitForURL("**/dashboard");
  await testIntro(p, name === "member");
  await p.locator('a[href="/team/members"]').waitFor();
  await p.goto(host + "/profile");
  return [p, Number(await p.locator("input[name=team]").first().inputValue())];
}
async function test() {
  const b = await require("playwright-core").chromium.launch({ channel: "chrome" });
  try {
    const [a, t] = await signup(b, "owner"),
      [m, u] = await signup(b, "member");
    console.log(t, u);
    const [multi, firstTeam] = await signup(await b.newContext(), "switcher");
    async function menuItem(name) {
      await multi.getByRole("button", { name: "账户菜单" }).click();
      await multi.getByRole("menuitem", { name }).click();
    }
    async function add(name) {
      await menuItem("添加账号");
      await multi.fill("[name=user]", name + seed);
      await multi.fill("[name=password]", password);
      await multi.locator("button[type=submit]").click();
    }
    await add("member");
    await multi.waitForURL("**/verify");
    await multi.getByText("返回登录").click();
    await multi.waitForURL("**/dashboard");
    const otherTab = await multi.context().newPage();
    await otherTab.goto(host + "/profile");
    await otherTab.locator("input[name=team]").first().waitFor({ state: "attached" });
    await add("owner");
    await multi.waitForURL("**/dashboard");
    async function checkTeam(expected) {
      await multi.goto(host + "/profile");
      assert.equal(Number(await multi.locator("input[name=team]").first().inputValue()), expected);
    }
    await checkTeam(t);
    await otherTab.waitForFunction(
      (expected) => Number(document.querySelector("input[name=team]")?.value) === expected,
      t,
    );
    await otherTab.close();
    await api(multi, "profile", t, { expectedLogin: "switcher" + seed, name: "stale" }, 403);
    await menuItem(new RegExp("@switcher" + seed));
    await multi.waitForURL("**/dashboard");
    await checkTeam(firstTeam);
    await menuItem("退出当前账号");
    await multi.waitForURL(host + "/");
    await multi.getByRole("button", { name: new RegExp("@owner" + seed) }).click();
    await multi.waitForURL("**/dashboard");
    await checkTeam(t);
    await multi.setViewportSize({ width: 390, height: 740 });
    await add("switcher");
    await multi.waitForURL("**/dashboard");
    await menuItem("退出当前账号");
    await multi.waitForURL(host + "/");
    await multi.getByRole("button", { name: new RegExp("@owner" + seed) }).click();
    await multi.waitForURL("**/dashboard");
    await menuItem("退出登录");
    await multi.waitForURL(host + "/");
    assert(
      !(await multi.context().cookies()).some((c) =>
        ["emp_accounts", "emp_session"].includes(c.name),
      ),
    );
    await multi.close();
    console.log("Multiple accounts PASS");
    await a.setViewportSize({ width: 375, height: 667 });
    await a.goto(host + "/profile?tab=security");
    await a.getByRole("button", { name: "更新密码" }).click();
    await expectFieldError(a, "old");
    await expectFieldError(a, "password");
    await a.fill("[name=old]", "wrong-password");
    await a.fill("[name=password]", password + "new");
    const [wrongPassword] = await Promise.all([
      a.waitForResponse(host + "/api/workspace", { timeout: 10000 }),
      a.locator("[name=password]").press("Enter"),
    ]);
    assert.equal(wrongPassword.status(), 403);
    assert.equal((await wrongPassword.json()).field, "old");
    await expectFieldError(a, "old");
    assert.equal(await a.inputValue("[name=password]"), password + "new");
    await a.getByRole("button", { name: "开启二次验证" }).click();
    const binding = a.getByRole("dialog");
    await binding.locator("#auth-code").fill("12");
    await binding.getByText("验证并开启").click();
    await expectFieldError(a, "code");
    assert(await binding.evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
    await binding.getByText("取消").click();
    await a.setViewportSize({ width: 1280, height: 800 });
    const profile = a.getByRole("link", { name: "个人资料", exact: true });
    await profile.hover();
    assert.equal(await profile.evaluate((el) => getComputedStyle(el).textDecorationLine), "none");
    for (const [key, url] of Object.entries({
      overview: "/dashboard",
      members: "/team/members",
      roles: "/team/roles",
      settings: "/team/settings",
      menus: "/system/menus",
      logs: "/system/logs",
      profile: "/profile",
    })) {
      const response = await a.goto(host + "/dashboard/" + key + "?legacy=1");
      assert.equal(a.url(), host + url + "?legacy=1");
      assert.equal(response.status(), 200);
    }
    await api(a, "profile", t, { name: "测试管理员" });
    await api(a, "rename", t, { name: "测试空间" });
    await require("./member-test.cjs")(b, host, a, t, api, seed);
    await a.goto(host + "/team/roles");
    await a.getByText("新建角色", { exact: true }).click();
    await a.getByRole("heading", { name: "创建角色" }).waitFor();
    const create = a.locator("form:has(input[value=role])").first();
    await create.getByText("邀请成员", { exact: true }).click();
    assert(await create.locator("#grant-members").isChecked());
    await create.getByRole("button", { name: "收起团队成员" }).click();
    assert.equal(await create.locator("#grant-invite").count(), 0);
    await create.getByRole("button", { name: "全部展开" }).click();
    await create.getByRole("button", { name: "全部收起" }).click();
    assert.equal(await create.getByRole("checkbox").count(), 0);
    await create.getByRole("button", { name: "展开团队管理" }).click();
    await create.getByRole("button", { name: "展开团队成员" }).click();
    assert(await create.locator("#grant-invite").isChecked());
    await create.getByRole("button", { name: "全部展开" }).click();
    await create.getByText("团队成员", { exact: true }).click();
    assert(!(await create.locator("#grant-invite").isChecked()));
    await create.getByRole("button", { name: "全选团队管理" }).click();
    assert.equal(await create.getByRole("checkbox", { checked: true }).count(), 13);
    assert(await create.locator("#grant-editMember").isChecked());
    assert(await create.locator("#grant-unbindAuthenticator").isChecked());
    await create.getByRole("button", { name: "清空团队管理" }).click();
    assert.equal(await create.getByRole("checkbox", { checked: true }).count(), 0);
    await create.getByText("操作日志", { exact: true }).click();
    await create.getByText("取消", { exact: true }).click();
    await a.getByRole("dialog").waitFor({ state: "detached" });
    await a.getByText("新建角色", { exact: true }).click();
    await create.locator("[name=name]").fill("观察员");
    assert(!(await create.locator("#grant-logs").isChecked()));
    for (const label of ["仪表盘", "团队成员"])
      await create.getByText(label, { exact: true }).click();
    const submit = create.locator("button[type=submit]");
    const saveGate = Promise.withResolvers();
    await a.route(
      "**/api/workspace",
      async (route) => {
        await saveGate.promise;
        await route.continue();
      },
      { times: 1 },
    );
    await submit.scrollIntoViewIfNeeded();
    await a
      .getByRole("dialog")
      .evaluate((el) => Promise.all(el.getAnimations().map((anim) => anim.finished)));
    const initialBox = await submit.boundingBox();
    await submit.click();
    try {
      await create.locator('button[aria-busy="true"]').waitFor();
      assert(await submit.isDisabled());
      assert.deepEqual(await submit.boundingBox(), initialBox);
    } finally {
      saveGate.resolve();
    }
    await a.locator("h2", { hasText: "观察员" }).waitFor();
    await a.getByPlaceholder("筛选角色…").fill("观察员");
    assert.equal(await a.locator("li h2").count(), 1);
    await a.getByRole("button", { name: "切换主题" }).click();
    await a.getByRole("menuitem", { name: "深色" }).click();
    await a.waitForSelector("html.dark");
    assert.equal(
      await a.evaluate(
        () =>
          getComputedStyle(document.documentElement, "::view-transition-new(root)").animationName,
      ),
      "reveal",
    );
    await a.goto(host + "/system/menus");
    await a.getByRole("button", { name: "编辑", exact: true }).first().click();
    const menu = a.locator("form:has(input[value=overview])").first();
    assert.equal(await a.getByRole("columnheader", { name: "排序" }).count(), 0);
    assert.equal(await menu.locator("[name=position]").count(), 0);
    await menu.getByRole("switch").click();
    await menu.getByText("保存").click();
    await a.waitForSelector("text=已保存");
    await a.getByText("隐藏", { exact: true }).first().waitFor();
    const handle = a.getByRole("button", { name: "拖动团队成员", exact: true });
    await a.getByRole("button", { name: "收起团队管理" }).click();
    assert.equal(await handle.count(), 0);
    await a.getByRole("button", { name: "展开团队管理" }).click();
    await handle.focus();
    for (const key of ["Space", "ArrowDown", "Space"]) await a.keyboard.press(key, { delay: 120 });
    await a.getByText("菜单顺序已保存").waitFor();
    await a.reload();
    const handles = await a
      .locator('button[aria-label^="拖动"]')
      .evaluateAll((nodes) => nodes.map((n) => n.ariaLabel));
    assert(handles.indexOf("拖动角色管理") < handles.indexOf("拖动团队成员"));

    await a.getByRole("button", { name: "全部收起" }).click();
    const groupHandle = a.getByRole("button", { name: "拖动团队管理分组" });
    const target = a.getByRole("button", { name: "拖动系统设置分组" });
    const box = await target.boundingBox();
    const label = a.getByRole("button", { name: "展开团队管理" });
    const originalX = (await label.boundingBox()).x;
    const gate = Promise.withResolvers();
    await a.route(
      "**/api/workspace",
      async (route) => {
        await gate.promise;
        await route.continue();
      },
      { times: 1 },
    );
    await groupHandle.hover();
    await a.mouse.down();
    await a.mouse.move(box.x + 12, box.y + 16, { steps: 12 });
    await a.mouse.up();
    try {
      await a.locator('[aria-busy="true"] table').waitFor();
      assert.equal((await label.boundingBox()).x, originalX, "保存时分组标题发生位移");
      assert(await groupHandle.isVisible());
    } finally {
      gate.resolve();
    }
    await a.getByText("菜单顺序已保存").waitFor();
    await a.getByRole("button", { name: "全部展开" }).click();
    await a.reload();
    const groups = await a
      .locator("tbody button[aria-label^=收起]")
      .evaluateAll((nodes) => nodes.map((n) => n.ariaLabel));
    assert.deepEqual(groups.slice(1, 3), ["收起系统设置", "收起团队管理"]);
    await a.goto(host + "/team/settings");
    await a.locator("input[name=name]").waitFor();
    await api(m, "profile", u, { name: "受邀成员" });
    await a.goto(host + "/team/members");
    await a.getByRole("button", { name: "邀请成员" }).click();
    const invite = a.locator("form:has(input[value=invite])");
    await invite.getByText("发送邀请").click();
    await expectFieldError(a, "login");
    await expectFieldError(a, "role");
    await invite.locator("[name=login]").fill("member" + seed);
    await invite.getByRole("combobox").click();
    await a.getByRole("option", { name: "观察员" }).click();
    assert.equal(await invite.locator("[aria-invalid=true]").count(), 0);
    const role = await invite.locator("select[name=role]").inputValue();
    await invite.getByText("发送邀请").click();
    await a.getByText(/等待接受/).waitFor();
    const pending = a.getByRole("row").filter({ hasText: "等待接受" });
    await pending.getByText("受邀成员", { exact: true }).waitFor();
    await pending.getByText("@member" + seed, { exact: true }).waitFor();
    await api(m, "switch", u, { id: t }, 403);
    await m.goto(host + "/profile?tab=invites");
    await m.getByText("接受邀请", { exact: true }).click();
    await m.waitForSelector("text=当前 · 观察员");
    await api(m, "rename", t, { name: "x" }, 403);
    await api(m, "invite", t, { login: "x", role }, 403);
    await api(m, "role", t, { name: "x" }, 403);
    await api(m, "profile", u, { name: "x" }, 403);
    await m.goto(host + "/team/members");
    assert.equal(await m.getByText("邀请成员").count(), 0);
    await m.goto(host + "/system/logs");
    await m.waitForSelector("[role=alert]", { state: "attached" });
    assert(m.url().includes("denied"));
    await a.reload();
    assert.equal(await a.getByRole("button", { name: "分配角色" }).count(), 0);
    await a.getByRole("button", { name: "编辑", exact: true }).click();
    const edit = a.locator("form:has(input[value=editMember])");
    const invitedId = await edit.locator("input[name=id]").inputValue();
    await api(a, "unbindAuthenticator", t, { id: invitedId, memberLogin: "member" + seed }, 403);
    await api(a, "resetPassword", t, { id: invitedId, password: password + "rejected" }, 403);
    await edit.locator("#member-name").fill("团队内姓名");
    await edit.getByRole("combobox").click();
    await a.getByRole("option", { name: "成员", exact: true }).click();
    await edit.getByText("保存").click();
    await a.waitForSelector("text=已保存");
    await a.getByText("团队内姓名", { exact: true }).waitFor();
    await m.goto(host + "/profile");
    assert.equal(await m.inputValue("#display-name"), "受邀成员");
    await m.getByText(/你在当前团队的姓名为「团队内姓名」/).waitFor();
    await m.goto(host + "/dashboard");
    await m.getByText("功能待建设").waitFor();
    assert.equal(await m.locator('[data-sidebar=menu] a[href="/dashboard"]').count(), 0);
    assert.equal((await m.request.get(host + "/apps")).status(), 404);
    await api(m, "resetMenus", t, {}, 403);
    await a.goto(host + "/system/menus");
    assert.equal(await a.locator("header input").count(), 0);
    const reset = a.getByRole("button", { name: "恢复默认设置", exact: true });
    await reset.click();
    await a.getByRole("alertdialog").getByText("取消").click();
    await a.getByText("隐藏", { exact: true }).waitFor();
    await reset.click();
    await a.getByRole("alertdialog").getByText("确认恢复").click();
    await a.waitForSelector("text=已保存");
    await a.getByText("隐藏", { exact: true }).waitFor({ state: "detached" });
    assert.equal(
      await a.locator("tbody button[aria-label^=收起]").nth(1).getAttribute("aria-label"),
      "收起团队管理",
    );
    await a.goto(host + "/team/members");
    await api(m, "reorder", t, {}, 403);
    await api(m, "menu", t, { key: "overview", section: "测试", title: "测试" }, 403);
    await api(m, "switch", t, { id: u });
    await m.goto(host + "/team/members");
    await m.getByRole("row").filter({ hasText: "受邀成员" }).waitFor();
    assert.equal(await m.getByText("团队内姓名", { exact: true }).count(), 0);
    await api(a, "memberStatus", t, { id: invitedId, disabled: "1" });
    await api(m, "switch", u, { id: t }, 403);
    await m.goto(host + "/dashboard");
    await m.locator('a[href="/dashboard"]').first().waitFor();
    await api(a, "memberStatus", t, { id: invitedId, disabled: "0" });
    await api(m, "switch", u, { id: t });
    await a.getByRole("button", { name: "移除", exact: true }).click();
    const removed = a.locator("tbody tr").filter({ hasText: "团队内姓名" });
    await a.getByRole("alertdialog").getByText("确认移除", { exact: true }).click();
    await a.waitForSelector("text=已保存");
    await removed.waitFor({ state: "detached" });
    await api(m, "profile", t, { name: "x" }, 403);
    await a.goto(host + "/system/logs");
    assert(await a.getByText("移除成员").count());
    await api(a, "password", t, { old: password, password: password + "new" });
    await a.reload();
    await a.getByRole("link", { name: "下一页" }).click();
    await a.getByText("第 2 /", { exact: false }).waitFor();
    await api(a, "create", t, { name: "新团队" });
    await a.goto(host + "/profile?tab=teams");
    assert(await a.getByText("新团队").count());
    await a.getByRole("button", { name: "切换团队" }).click();
    await a.getByRole("menuitem", { name: "测试空间", exact: true }).click();
    await a.getByText("当前 · 所有者").first().waitFor();
    await a.waitForFunction(
      (expected) => Number(document.querySelector("input[name=team]")?.value) === expected,
      t,
    );
    await a.getByRole("button", { name: "账户菜单" }).click();
    await a.getByRole("menuitem", { name: "退出登录" }).click();
    await a.waitForURL(host + "/");
    await a.fill("[name=user]", "owner" + seed);
    await a.fill("[name=password]", password + "new");
    await a.click("button[type=submit]");
    await a.waitForURL("**/dashboard");
    await testAuthenticator(b, host, a, "owner" + seed, password + "new");
    console.log("PASS");
  } finally {
    await b.close();
  }
}
async function run(env) {
  const dir = mkdtempSync(join(tmpdir(), "emp-workspace-"));
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
    { env: { ...env, EMP_DATA_DIR: dir }, stdio: ["ignore", "pipe", "inherit"] },
  );
  const exit = once(server, "exit");
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on("data", (data) => {
        if (data.toString().includes("Ready in")) resolve();
      });
      exit.then(() => reject(Error("测试服务器未启动")));
    });
    await test();
  } finally {
    server.kill();
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    await exit;
    clearTimeout(timer);
    rmSync(dir, { recursive: true });
  }
}
require("./test-db.cjs")(run).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
