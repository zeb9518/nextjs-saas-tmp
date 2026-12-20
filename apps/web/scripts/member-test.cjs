const assert = require("node:assert/strict");
const { TOTP } = require("otpauth");

module.exports = async function testMembers(browser, host, owner, team, api, seed) {
  const login = "staff" + seed;
  let displayName = "测试成员";
  const dialog = owner.getByRole("dialog");
  const row = owner.getByRole("row").filter({ hasText: login });
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  const passwordInput = dialog.locator("#member-password");
  async function expectIdentity(root) {
    await root.getByText(displayName, { exact: true }).waitFor();
    await root.getByText(login).waitFor();
    assert(await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  }
  async function signIn(password, destination, rejection) {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    await p.goto(host);
    await p.fill("[name=user]", login);
    await p.fill("[name=password]", password);
    await button(p, "登录").click();
    if (rejection) {
      await p.getByRole("alert").filter({ hasText: rejection }).waitFor();
      assert(!(await p.context().cookies()).some((c) => c.name === "emp_session"));
      await p.close();
      return;
    }
    await p.waitForURL(host + destination);
    return p;
  }
  async function status(label, next) {
    await button(row, label).click();
    await expectIdentity(owner.getByRole("alertdialog"));
    const refreshed = owner.waitForEvent("load");
    await button(owner.getByRole("alertdialog"), "确认" + label).click();
    await refreshed;
    await row.getByText(next, { exact: true }).waitFor();
  }
  await api(owner, "role", team, { name: "仅个人中心" });
  await owner.goto(host + "/team/members");
  await button(owner, "添加成员").click();
  await dialog.locator("[name=login]").fill("owner" + seed);
  await dialog.locator("[name=name]").fill("测试成员");
  await dialog.getByRole("combobox").click();
  await owner.getByRole("option", { name: "仅个人中心", exact: true }).click();
  const roleId = await dialog.locator("select[name=role]").inputValue();
  assert.equal(await passwordInput.inputValue(), "");
  assert(await button(dialog, "复制密码").isDisabled());
  await button(dialog, "创建成员").click();
  await dialog.locator("#member-password[aria-invalid=true]").waitFor();
  await button(dialog, "生成密码").click();
  const original = await passwordInput.inputValue();
  assert.equal(original.length, 20);
  await button(dialog, "隐藏密码").click();
  assert.equal(await passwordInput.getAttribute("type"), "password");
  await button(dialog, "显示密码").click();
  assert.equal(await passwordInput.getAttribute("type"), "text");
  // Verify copying without touching the system clipboard.
  await owner.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.copiedPasswordMatches = value === document.querySelector("#member-password").value;
        },
      },
    });
  });
  await button(dialog, "复制密码").click();
  await dialog.getByText("密码已复制").waitFor();
  assert(await owner.evaluate(() => window.copiedPasswordMatches));
  await button(dialog, "重新生成").click();
  const password = await passwordInput.inputValue();
  assert(password !== original && password.length === 20);
  for (const pattern of [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/]) assert(pattern.test(password));
  await button(dialog, "创建成员").click();
  await dialog.getByRole("alert").filter({ hasText: "账号已存在" }).waitFor();
  assert.equal(await passwordInput.inputValue(), password);
  assert.equal(await dialog.locator("select[name=role]").inputValue(), roleId);
  await dialog.locator("[name=login]").fill(login);
  await button(dialog, "创建成员").click();
  await dialog.getByText("已添加成员").waitFor();
  await expectIdentity(dialog);
  assert((await dialog.locator("code").last().textContent()) === password);
  await button(dialog, "完成").click();
  await row.getByText("仅个人中心", { exact: true }).waitFor();
  await expectIdentity(row);
  await row.getByText("未绑定", { exact: true }).waitFor();
  assert.equal(await button(row, "解绑验证器").count(), 0);
  const user = await signIn(password, "/profile");
  await button(user, "暂时跳过").click();
  await api(user, "create", team, { name: "不可创建" }, 403);
  await api(user, "addMember", team, { login: "unauthorized", role: roleId, password }, 403);
  await owner.setViewportSize({ width: 375, height: 667 });
  await row.getByRole("button", { name: login + " 的成员操作" }).click();
  await expectIdentity(owner.getByRole("menu"));
  assert.equal(await owner.getByRole("menuitem", { name: "分配角色" }).count(), 0);
  await owner.getByRole("menuitem", { name: "编辑", exact: true }).click();
  const id = await dialog.locator("[name=id]").inputValue();
  const nameInput = dialog.getByLabel("姓名", { exact: true });
  assert.equal(await nameInput.inputValue(), displayName);
  assert.equal(await dialog.locator("select[name=role]").inputValue(), roleId);
  await nameInput.fill("  ");
  await button(dialog, "保存").click();
  await dialog.getByText("请输入成员姓名").waitFor();
  displayName = "测试审计员";
  await nameInput.fill(displayName);
  await dialog.getByRole("combobox").click();
  await owner.getByRole("option", { name: "审计员", exact: true }).click();
  await button(dialog, "保存").click();
  await row.getByText("审计员", { exact: true }).waitFor();
  await expectIdentity(row);
  await api(
    owner,
    "editMember",
    team,
    {
      id,
      memberLogin: login,
      originalName: "测试成员",
      originalRole: roleId,
      name: "过期修改",
      role: roleId,
    },
    403,
  );
  await user.goto(host + "/profile");
  assert.equal(await user.inputValue("#display-name"), displayName);
  await user.goto(host + "/system/logs");
  await user.getByRole("heading", { name: "操作日志", exact: true }).waitFor();
  for (const op of ["memberStatus", "resetPassword", "assign", "editMember", "unbindAuthenticator"])
    await api(
      user,
      op,
      team,
      { id, memberLogin: login, password, role: roleId, disabled: "1" },
      403,
    );
  await api(owner, "resetPassword", team, { id, memberLogin: "stale", password }, 403);
  await owner.setViewportSize({ width: 1280, height: 800 });
  await status("禁用", "已禁用");
  await user.goto(host + "/dashboard");
  await user.waitForURL(host + "/");
  await signIn(password, null, "账号已禁用");
  await status("启用", "已启用");
  const active = await signIn(password, "/dashboard");
  await active.goto(host + "/profile?tab=security");
  await button(active, "开启二次验证").click();
  const enrollment = active.getByRole("dialog");
  await enrollment.locator("summary").click();
  const otp = new TOTP({ secret: await enrollment.locator("code").textContent() });
  await enrollment.locator("#auth-code").fill(otp.generate());
  await enrollment.getByText("验证并开启").click();
  const recovery = (await enrollment.locator("pre").textContent()).split("\n")[0];
  await enrollment.getByText("我已保存").click();
  const challenge = await signIn(password, "/verify");
  await owner.reload();
  await row.getByText("已绑定", { exact: true }).waitFor();
  await button(row, "解绑验证器").click();
  await button(owner.getByRole("alertdialog"), "取消").click();
  await button(row, "重置密码").click();
  await expectIdentity(dialog);
  assert.equal(await passwordInput.inputValue(), "");
  await button(dialog, "生成密码").waitFor();
  await passwordInput.fill("short");
  await button(dialog, "确认重置").click();
  await dialog.locator("#member-password[aria-invalid=true]").waitFor();
  await button(dialog, "重新生成").click();
  const next = await passwordInput.inputValue();
  assert(next.length === 20 && next !== password);
  await button(dialog, "确认重置").click();
  await dialog.getByText("密码已重置").waitFor();
  await expectIdentity(dialog);
  assert((await dialog.locator("code").last().textContent()) === next);
  await button(dialog, "完成").click();
  await active.goto(host + "/dashboard");
  await active.waitForURL(host + "/");
  await challenge.reload();
  await challenge.waitForURL(host + "/?error=expired");
  await signIn(password, null, "账号或密码错误");
  const after = await signIn(next, "/verify");
  await after.getByText("使用恢复码", { exact: true }).click();
  await after.fill("#auth-code", recovery);
  await after.click("button[type=submit]");
  await after.waitForURL(host + "/dashboard");
  await after.goto(host + "/system/logs");
  await after.getByText("重置成员密码", { exact: true }).waitFor();
  const log = await after.locator("body").innerText();
  assert(!log.includes(password) && !log.includes(next));
  const pending = await signIn(next, "/verify");
  await owner.setViewportSize({ width: 375, height: 667 });
  await row.getByText("验证器已绑定", { exact: true }).waitFor();
  await button(row, login + " 的成员操作").click();
  await owner.getByRole("menuitem", { name: "解绑验证器" }).click();
  const confirm = owner.getByRole("alertdialog");
  await expectIdentity(confirm);
  await confirm.getByText(/原动态验证码和恢复码将失效/).waitFor();
  const refreshed = owner.waitForEvent("load");
  await button(confirm, "确认解绑").click();
  await refreshed;
  await row.getByText("验证器未绑定", { exact: true }).waitFor();
  await owner.setViewportSize({ width: 1280, height: 800 });
  await row.getByText("未绑定", { exact: true }).waitFor();
  assert.equal(await button(row, "解绑验证器").count(), 0);
  await after.goto(host + "/dashboard");
  await after.waitForURL(host + "/");
  await pending.reload();
  await pending.waitForURL(host + "/?error=expired");
  const unbound = await signIn(next, "/dashboard");
  await unbound.goto(host + "/system/logs");
  await unbound.getByText("解绑 Google Authenticator", { exact: true }).waitFor();
  await api(owner, "unbindAuthenticator", team, { id, memberLogin: login }, 403);
  await button(row, "移除").click();
  await expectIdentity(owner.getByRole("alertdialog"));
  await button(owner.getByRole("alertdialog"), "确认删除账号").click();
  await row.waitFor({ state: "detached" });
  await unbound.goto(host + "/dashboard");
  await unbound.waitForURL(host + "/");
  await Promise.all([user, active, challenge, after, pending, unbound].map((p) => p.close()));
  console.log(
    "Member creation, password generation, roles, access, reset, authenticator status and unbinding PASS",
  );
};
