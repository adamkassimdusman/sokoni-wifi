import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  admin,
  customer,
  login,
  rateLimit,
  changePassword,
} from "../../../lib/auth";
import { rows, tx } from "../../../lib/db";
import {
  trial,
  order,
  synchronize,
  verifySimulated,
  redeem,
  vouchers,
  audit,
  hash,
} from "../../../lib/service";
import { productionBilling, getLiveStatus } from "../../../lib/live-billing";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const integer = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max);
async function handle(req: NextRequest) {
  try {
    const path = req.nextUrl.pathname.slice(5);
    const write = req.method === "POST";
    const localHost = req.headers.get("host") || "";
    const expectedOrigin =
      process.env.APP_ORIGIN ||
      (/^((localhost)|(127\.0\.0\.1))(:\d+)?$/.test(localHost)
        ? "http://" + localHost
        : "");
    if (
      write &&
      (!expectedOrigin || req.headers.get("origin") !== expectedOrigin)
    )
      return NextResponse.json({ error: "Origin rejected" }, { status: 403 });
    const readPaths = ["health", "me", "admin/data", "portal"];
    if (
      (write && readPaths.includes(path)) ||
      (!write && !readPaths.includes(path))
    )
      return NextResponse.json(
        { error: "Method not allowed" },
        { status: 405 },
      );
    const body = write ? await req.json() : {};
    if (path === "health") {
      try {
        await rows("SELECT 1");
        return NextResponse.json({
          ok: true,
          mode: productionBilling() ? "production" : "simulation",
          database: "connected",
        });
      } catch {
        return NextResponse.json(
          { ok: false, mode: productionBilling() ? "production" : "simulation", database: "unavailable" },
          { status: 503 },
        );
      }
    }
    if (path === "login") {
      await rateLimit("login", 20);
      return NextResponse.json(
        await login(
          z.email().parse(body.email),
          z.string().max(200).parse(body.password),
        ),
      );
    }
    if (path === "logout") {
      const jar = await cookies();
      const token = jar.get("sokoni_admin")?.value;
      if (token)
        await rows("DELETE FROM auth_sessions WHERE token_hash=$1", [
          hash(token),
        ]);
      jar.delete("sokoni_admin");
      return NextResponse.json({ ok: true });
    }
    if (path === "me") return NextResponse.json({ admin: await admin() });
    if (path.startsWith("admin/")) {
      const a = await admin();
      if (!a)
        return NextResponse.json(
          { error: "Sign in required" },
          { status: 401 },
        );
      if (write && a.role !== "owner")
        return NextResponse.json(
          { error: "Owner permission required" },
          { status: 403 },
        );
      if (path === "admin/password") {
        await rateLimit("password:" + a.id, 5);
        await changePassword(
          a.id,
          z.string().max(200).parse(body.current_password),
          z.string().max(200).parse(body.new_password),
        );
        return NextResponse.json({ ok: true, signInRequired: true });
      }
      const live = productionBilling();
      if (live && write && ["admin/session","admin/vouchers","admin/payment"].includes(path)) return NextResponse.json({error:"Use the live billing workspace. Simulator controls are disabled in production."},{status:403});
      if (!live) await synchronize();
      if (path === "admin/data" && live) {
        const [status, settings, packages, logs] = await Promise.all([getLiveStatus(),rows("SELECT * FROM settings"),rows("SELECT * FROM packages ORDER BY price_minor"),rows("SELECT * FROM audit ORDER BY created_at DESC LIMIT 100")]);
        const sessions = status.grants.map(g=>({...g,device_id:g.mac,name:g.package_name,kind:g.source==="hardware_test"?"hardware test":"paid",blocked:g.status==="revoked",starts_at:g.created_at}));
        const orders = status.grants.filter(g=>g.source==="manual_verified"||g.source==="payhero_verified").map(g=>({id:g.id,name:g.package_name,amount_minor:g.amount_minor,receipt:g.receipt,status:"paid",created_at:g.created_at,phone:""}));
        const devices = Array.from(new Set(status.grants.map(g=>g.mac))).map(id=>({id}));
        return NextResponse.json({mode:"production",settings:{...settings[0],router_online:!!status.router?.online},packages,sessions,orders,devices,vouchers:[],audit:logs,jobs:status.grants.filter(g=>g.status==="pending").map(g=>({id:g.id,status:"pending",attempts:g.last_offer?1:0,last_error:null})),network:status.router,manualEnabled:status.manualEnabled,serverTime:new Date()});
      }
      if (path === "admin/data") {
        const [settings, packages, sessions, orders, devices, vs, logs, jobs] =
          await Promise.all([
            rows("SELECT * FROM settings"),
            rows("SELECT * FROM packages ORDER BY price_minor"),
            rows(
              "SELECT e.*,p.name,d.blocked FROM entitlements e JOIN packages p ON p.id=e.package_id JOIN devices d ON d.id=e.device_id ORDER BY starts_at DESC LIMIT 500",
            ),
            rows(
              "SELECT o.*,p.name FROM orders o JOIN packages p ON p.id=o.package_id ORDER BY created_at DESC LIMIT 500",
            ),
            rows("SELECT * FROM devices"),
            rows(
              "SELECT label,package_id,max_uses,uses,expires_at FROM vouchers ORDER BY expires_at DESC LIMIT 500",
            ),
            rows("SELECT * FROM audit ORDER BY created_at DESC LIMIT 100"),
            rows("SELECT * FROM jobs ORDER BY updated_at DESC LIMIT 100"),
          ]);
        return NextResponse.json({
          settings: settings[0],
          packages,
          sessions,
          orders,
          devices,
          vouchers: vs,
          audit: logs,
          jobs,
          serverTime: new Date(),
        });
      }
      if (path === "admin/package") {
        const p = z
          .object({
            id: z.string(),
            name: z.string().min(1).max(50),
            minutes: integer(1, 525600),
            price_minor: integer(0, 100000000),
            download: integer(1, 1000),
            upload: integer(1, 1000),
            active: z.boolean(),
          })
          .parse(body);
        await tx(async (d) => {
          await d.query(
            "UPDATE packages SET name=$2,minutes=$3,price_minor=$4,download=$5,upload=$6,active=$7 WHERE id=$1",
            [
              p.id,
              p.name,
              p.minutes,
              p.price_minor,
              p.download,
              p.upload,
              p.active,
            ],
          );
          await audit(d, a.email, "package.updated", p);
        });
      } else if (path === "admin/settings") {
        const s = z
          .object({
            brand: z.string().min(1).max(60),
            welcome: z.string().max(200),
            support: z.string().regex(/^(254[17]\d{8})?$/),
            trial_minutes: integer(1, 1440),
            renewal_hours: integer(1, 8760),
            router_online: z.boolean(),
          })
          .parse(body);
        await tx(async (d) => {
          await d.query(
            "UPDATE settings SET brand=$1,welcome=$2,support=$3,trial_minutes=$4,renewal_hours=$5,router_online=$6",
            [
              s.brand,
              s.welcome,
              s.support,
              s.trial_minutes,
              s.renewal_hours,
              s.router_online,
            ],
          );
          await audit(d, a.email, "settings.updated", s);
        });
      } else if (path === "admin/session") {
        const p = z
          .object({
            id: z.string(),
            action: z.enum(["disconnect", "block", "unblock", "extend"]),
            minutes: integer(1, 43200).optional(),
          })
          .parse(body);
        await tx(async (d) => {
          const e = (
            await d.query("SELECT * FROM entitlements WHERE id=$1 FOR UPDATE", [
              p.id,
            ])
          ).rows[0];
          if (!e) throw Error("Session not found");
          if (p.action === "extend") {
            if (["expired", "revoked"].includes(e.status))
              throw Error("Only unexpired sessions can be extended");
            await d.query(
              "UPDATE entitlements SET expires_at=expires_at+($2*interval '1 minute'),status='pending' WHERE id=$1",
              [p.id, p.minutes || 60],
            );
            await d.query(
              "UPDATE jobs SET status='pending' WHERE entitlement_id=$1",
              [p.id],
            );
          } else if (p.action === "unblock") {
            await d.query("UPDATE devices SET blocked=false WHERE id=$1", [
              e.device_id,
            ]);
          } else {
            if (p.action === "block")
              await d.query("UPDATE devices SET blocked=true WHERE id=$1", [
                e.device_id,
              ]);
            await d.query(
              "UPDATE entitlements SET status='revoked' WHERE device_id=$1",
              [e.device_id],
            );
          }
          await audit(d, a.email, "session." + p.action, p);
        });
      } else if (path === "admin/vouchers") {
        const p = z
          .object({
            package_id: z.string(),
            count: integer(1, 100),
            uses: integer(1, 100),
            days: integer(1, 365),
          })
          .parse(body);
        return NextResponse.json({
          codes: await vouchers(p.package_id, p.count, p.uses, p.days, a.email),
        });
      } else if (path === "admin/payment") {
        if (process.env.VERCEL || process.env.LIPA_HARAKA_API_KEY || process.env.PAYHERO_AUTH_TOKEN || productionBilling())
          return NextResponse.json(
            {
              error:
                "Simulated payment approval is disabled on hosted or payment-configured installations.",
            },
            { status: 403 },
          );
        const p = z
          .object({
            id: z.string(),
            outcome: z.enum(["paid", "failed", "cancelled"]),
          })
          .parse(body);
        await verifySimulated(p.id, p.outcome);
        await tx((d) => audit(d, a.email, "simulation.payment", p));
      } else if (path !== "admin/sync")
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (!live) await synchronize();
      return NextResponse.json({ ok: true });
    }
    // Public hotspot preview: real access is enforced by RouterOS; no simulated customer purchases.
    if (
      productionBilling() &&
      write &&
      ["trial", "orders", "redeem"].includes(path)
    )
      return NextResponse.json(
        { error: "Online checkout is temporarily unavailable; do not send payment through this portal." },
        { status: 503 },
      );
    const key = await customer();
    if (write) {
      await rateLimit("customer-global", 100);
      await rateLimit(key, 15);
    }
    if (!productionBilling()) await synchronize();
    if (path === "portal") {
      const [settings, packages, sessions, orders] = await Promise.all([
        rows(
          "SELECT brand,welcome,support,trial_minutes,renewal_hours FROM settings",
        ),
        rows("SELECT * FROM packages WHERE active=true ORDER BY price_minor"),
        rows(
          "SELECT e.*,p.name FROM entitlements e JOIN packages p ON p.id=e.package_id WHERE device_id=$1 ORDER BY starts_at DESC",
          [key],
        ),
        rows(
          "SELECT id,status,receipt,amount_minor,created_at FROM orders WHERE device_id=$1 ORDER BY created_at DESC LIMIT 10",
          [key],
        ),
      ]);
      return NextResponse.json({
        settings: settings[0],
        packages,
        sessions: productionBilling() ? [] : sessions,
        orders: productionBilling() ? [] : orders,
        serverTime: new Date(),
        mode: productionBilling() ? "production" : "simulation",
      });
    }
    if (path === "trial") {
      if (body.accepted !== true)
        throw Error("Accept the terms before continuing");
      await trial(key);
    } else if (path === "orders") {
      const p = z
        .object({ package_id: z.string(), phone: z.string().max(30) })
        .parse(body);
      return NextResponse.json({ id: await order(key, p.package_id, p.phone) });
    } else if (path === "redeem")
      await redeem(key, z.string().min(1).max(100).parse(body.code));
    else return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!productionBilling()) await synchronize();
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? "Check the values and try again."
        : e instanceof Error
          ? e.message
          : "Request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
export const GET = handle;
export const POST = handle;
