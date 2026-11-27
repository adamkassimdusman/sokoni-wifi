import { hash as passwordHash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { tx } from "../lib/db";
import { id } from "../lib/service";
async function main() {
  const email = process.env.ADMIN_EMAIL || "admin@sokoni.local";
  const password =
    process.env.ADMIN_PASSWORD || randomBytes(18).toString("base64url");
  if (password.length < 12)
    throw Error("ADMIN_PASSWORD must contain at least 12 characters");
  await tx(async (d) => {
    if (
      (await d.query("SELECT 1 FROM admins WHERE email=$1", [email])).rows
        .length
    )
      throw Error("Administrator already exists; password unchanged");
    await d.query(
      "INSERT INTO admins(id,email,password_hash) VALUES($1,$2,$3)",
      [id(), email, await passwordHash(password, 12)],
    );
  });
  console.log("Administrator created:", email);
  if (!process.env.ADMIN_PASSWORD)
    console.log("Generated local password (save securely):", password);
  process.exit(0);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
