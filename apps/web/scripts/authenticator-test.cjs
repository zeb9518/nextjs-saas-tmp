const assert = require("node:assert/strict");
const { TOTP } = require("otpauth");

async function testIntro(page, bind) {
  const dialog = page.getByRole("dialog");
  await dialog.getByText("要开启二次验证吗？").waitFor();
  await dialog.locator('a[href*="apps.apple.com"][href*="388497605"]').waitFor();
  await dialog.locator('a[href*="play.google.com"][href*="authenticator2"]').waitFor();
  if (bind) {
    await dialog.getByText("立即绑定").click();
    await dialog.locator("summary").click();
    assert.equal(await dialog.locator("input[type=password]").count(), 0);
    const otp = new TOTP({ secret: await dialog.locator("code").textContent() });
    await dialog.locator("#auth-code").fill(otp.generate());
    await dialog.getByText("验证并开启").click();
    await dialog.getByText("我已保存").click();
  } else {
    await dialog.getByText("暂时跳过").click();
  }
  await dialog.waitFor({ state: "detached" });
  await page.reload();
  await page.getByRole("button", { name: "账户菜单" }).click();
  await page.getByRole("menuitem", { name: "账号安全" }).click();
  await page.waitForURL("**/profile?tab=security");
  await page.getByRole("button", { name: bind ? "关闭二次验证" : "开启二次验证" }).waitFor();
  console.log("First login", bind ? "enroll" : "skip", "PASS");
}

async function testAuthenticator(browser, host, account, login, password) {
  async function signIn(destination = "/verify") {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(host);
    await page.fill("[name=user]", login);
    await page.fill("[name=password]", password);
    await page.click("button[type=submit]");
    await page.waitForURL(host + destination);
    return page;
  }
  async function submitCode(page, code) {
    if (code.includes("-")) await page.getByText("使用恢复码", { exact: true }).click();
    await page.fill("#auth-code", code);
    await page.click("button[type=submit]");
  }
  const security = host + "/profile?tab=security";
  const before = await signIn("/dashboard");
  await account.goto(security);
  await account.getByRole("button", { name: "开启二次验证" }).click();
  const dialog = account.getByRole("dialog");
  await dialog.locator("svg:has(title)").waitFor();
  await dialog.locator("summary").click();
  const secret = await dialog.locator("code").textContent();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  const otp = new TOTP({ secret, period: 30, digits: 6 });
  assert.equal(await dialog.locator("input[type=password]").count(), 0);
  const invalid = ["000000", "111111", "222222", "333333", "444444", "555555"].find(
    (token) => otp.validate({ token, window: 2 }) === null,
  );
  await dialog.locator("#auth-code").fill(invalid);
  await dialog.getByText("验证并开启").click();
  await dialog.getByText(/验证码不正确/).waitFor();
  // Enroll one step behind to test clock skew without waiting for a new token.
  if (otp.remaining() < 1500) await new Promise((resolve) => setTimeout(resolve, 1600));
  const first = otp.generate({ timestamp: Date.now() - 30000 });
  await dialog.locator("#auth-code").fill(first);
  await dialog.getByText("验证并开启").click();
  const codes = (await dialog.locator("pre").textContent()).split("\n");
  assert.equal(new Set(codes).size, 8);
  await dialog.getByText("我已保存").click();
  await account.getByRole("button", { name: "关闭二次验证" }).waitFor();
  await before.goto(security);
  await before.waitForURL(host + "/");

  const verify = await signIn();
  const cookies = await verify.context().cookies();
  assert(cookies.some((c) => c.name === "emp_challenge" && c.httpOnly));
  assert(!cookies.some((c) => c.name === "emp_session"));
  assert.equal((await verify.request.get(host + "/dashboard", { maxRedirects: 0 })).status(), 307);
  await submitCode(verify, first);
  await verify.locator("#auth-code[aria-invalid=true]").waitFor();
  const current = otp.generate();
  await submitCode(verify, current);
  await verify.waitForURL(host + "/dashboard");
  assert(!(await verify.context().cookies()).some((c) => c.name === "emp_challenge"));

  const recovery = await signIn();
  await submitCode(recovery, current);
  await recovery.locator("#auth-code[aria-invalid=true]").waitFor();
  await submitCode(recovery, codes[0]);
  await recovery.waitForURL(host + "/dashboard");
  const reused = await signIn();
  await submitCode(reused, codes[0]);
  await reused.locator("#auth-code[aria-invalid=true]").waitFor();
  await recovery.goto(security);
  await recovery.getByRole("button", { name: "关闭二次验证" }).click();
  await recovery.fill("#auth-password", "invalid-password");
  await recovery.getByText("使用恢复码").click();
  await recovery.fill("#auth-code", codes[1]);
  await recovery.getByText("确认关闭").click();
  await recovery.getByText("当前密码不正确。").waitFor();
  await recovery.fill("#auth-password", password);
  await recovery.getByText("确认关闭").click();
  await recovery.getByRole("button", { name: "开启二次验证" }).waitFor();
  await reused.reload();
  await reused.waitForURL(host + "/?error=expired");
  await signIn("/dashboard");
  console.log(
    "Authenticator enrollment, session revocation, login, replay, recovery and disable PASS",
  );
}

module.exports = { testIntro, testAuthenticator };
