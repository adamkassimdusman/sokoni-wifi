import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { compare, hash as passwordHash } from "bcryptjs";
import { rows, tx } from "./db";
import { hash, audit } from "./service";
import { allowedOwner, validatePassword } from "./owner";
export async function admin() {
  const token = (await cookies()).get("sokoni_admin")?.value;
  if (!token) return null;
  const account =
    (
      await rows(
        "SELECT a.id,a.email,a.role FROM auth_sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>now()",
        [hash(token)],
      )
    )[0] || null;
  return account && allowedOwner(account.email) && account.role === "owner"
    ? account
    : null;
}
export async function login(email: string, password: string) {
  if (!allowedOwner(email)) throw Error("Incorrect email or password");
  const a = (
    await rows("SELECT * FROM admins WHERE email=$1", [
      email.trim().toLowerCase(),
    ])
  )[0];
  if (!a || a.role !== "owner" || !(await compare(password, a.password_hash)))
    throw Error("Incorrect email or password");
  const token = randomBytes(32).toString("hex");
  await tx(async (d) => {
    const locked = (
      await d.query(
        "SELECT password_hash,role,email FROM admins WHERE id=$1 FOR UPDATE",
        [a.id],
      )
    ).rows[0];
    if (
      !locked ||
      locked.password_hash !== a.password_hash ||
      locked.role !== "owner" ||
      !allowedOwner(locked.email)
    )
      throw Error("Credentials changed; sign in again");
    await d.query(
      "INSERT INTO auth_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,$3)",
      [hash(token), a.id, new Date(Date.now() + 8 * 3600000)],
    );
    await audit(d, a.email, "admin.login");
  });
  (await cookies()).set("sokoni_admin", token, {
    httpOnly: true,
    sameSite: "strict",
    secure:
      Boolean(process.env.VERCEL) ||
      process.env.APP_ORIGIN?.startsWith("https:"),
    path: "/",
    maxAge: 28800,
  });
  return { email: a.email, role: a.role };
}
export async function customer() {
  const jar = await cookies();
  let token = jar.get("sokoni_device")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    jar.set("sokoni_device", token, {
      httpOnly: true,
      sameSite: "lax",
      secure:
        Boolean(process.env.VERCEL) ||
        process.env.APP_ORIGIN?.startsWith("https:"),
      path: "/",
      maxAge: 31536000,
    });
  }
  return hash(token);
}
export async function rateLimit(key: string, max = 30) {
  await tx(async (d) => {
    const r = (
      await d.query(
        "INSERT INTO rate_limits(key,hits,reset_at) VALUES($1,1,now()+interval '1 minute') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_limits.reset_at<now() THEN 1 ELSE rate_limits.hits+1 END,reset_at=CASE WHEN rate_limits.reset_at<now() THEN now()+interval '1 minute' ELSE rate_limits.reset_at END RETURNING hits",
        [key],
      )
    ).rows[0];
    if (r.hits > max) throw Error("Too many requests. Please wait a minute.");
  });
}

export async function changePassword(
  adminId: string,
  current: string,
  next: string,
) {
  validatePassword(next);
  const newHash = await passwordHash(next, 12);
  await tx(async (d) => {
    const a = (
      await d.query("SELECT * FROM admins WHERE id=$1 FOR UPDATE", [adminId])
    ).rows[0];
    if (
      !a ||
      !allowedOwner(a.email) ||
      a.role !== "owner" ||
      !(await compare(current, a.password_hash))
    )
      throw Error("Incorrect current password");
    await d.query("UPDATE admins SET password_hash=$2 WHERE id=$1", [
      adminId,
      newHash,
    ]);
    await d.query("DELETE FROM auth_sessions WHERE admin_id=$1", [adminId]);
    await audit(d, a.email, "admin.password_changed");
  });
  (await cookies()).delete("sokoni_admin");
}
