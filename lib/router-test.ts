import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
export const TEST_SECONDS = 120;

export function routerAuthorized(header: string | null, token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token) || header?.length !== 71) return false;
  return timingSafeEqual(createHash("sha256").update(header).digest(), createHash("sha256").update("Bearer " + token).digest());
}
export function validTestDevice(ip: unknown, mac: unknown): ip is string {
  if (typeof ip !== "string" || typeof mac !== "string") return false;
  const m = /^10\.20\.30\.(\d{1,3})$/.exec(ip);
  if (!m || Number(m[1]) < 2 || Number(m[1]) > 254 || String(Number(m[1])) !== m[1]) return false;
  if (!/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac) || mac === "00:00:00:00:00:00") return false;
  return (parseInt(mac.slice(0, 2), 16) & 1) === 0;
}
export function testPayload(job: { job_id: string; ip: string; mac: string }) {
  if (!/^[a-f0-9]{16}$/.test(job.job_id) || !validTestDevice(job.ip, job.mac)) throw new Error("Invalid test job");
  return ["TEST", job.job_id, job.ip, job.mac, "cw-test-" + job.job_id, randomBytes(24).toString("hex"), TEST_SECONDS].join("|");
}
