import { isIP } from "node:net";
import type { Context } from "hono";

function address(value?: string): string | null {
  const ip = value?.trim().toLowerCase();
  if (!ip || !isIP(ip) || ip.includes("%")) return null;
  if (ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4) return ip.slice(7);
  return ip;
}

// Walk from the socket peer towards the client, stopping at the first untrusted hop.
export function clientIp(context: Context): string | null {
  let peer = address((context.env as { reader?: string } | undefined)?.reader);
  if (!peer) return null;
  const trusted = (process.env.TRUSTED_PROXY_IPS ?? "127.0.0.1,::1").split(",").map(address);
  if (!trusted.includes(peer)) return peer;
  const forwarded = context.req.header("x-forwarded-for");
  if (!forwarded) return address(context.req.header("x-real-ip")) ?? peer;
  for (const hop of forwarded.split(",").reverse()) {
    const next = address(hop);
    if (!next) break;
    peer = next;
    if (!trusted.includes(peer)) break;
  }
  return peer;
}
