import dns from "node:dns/promises";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { REQUEST_TIMEOUT_MS } from "./config.js";

// Set MCP_ALLOW_LOCAL=1 to allow http and loopback endpoints for local testing.
export const ALLOW_LOCAL = process.env.MCP_ALLOW_LOCAL === "1";

// True only for addresses that are public unicast. Anything in a special-purpose range is refused.
export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return false; // this net, private, loopback
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
    if (a === 169 && b === 254) return false; // link-local and cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false; // private
    if (a === 192 && b === 0 && c === 0) return false; // IETF protocol assignments
    if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
    if (a === 192 && b === 88 && c === 99) return false; // 6to4 relay anycast
    if (a === 192 && b === 168) return false; // private
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
    if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
    if (a >= 224) return false; // multicast, reserved, broadcast
    return true;
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (l === "::" || l === "::1") return false;
    if (/^fe[89ab]/.test(l)) return false; // link-local fe80::/10
    if (/^fe[c-f]/.test(l)) return false; // site-local fec0::/10 and unique-local fc00::/7 (fd)
    if (/^f[cd]/.test(l)) return false; // unique-local fc00::/7
    if (/^ff/.test(l)) return false; // multicast
    if (/^2002:/.test(l)) return false; // 6to4 (can embed private IPv4)
    if (/^64:ff9b:/.test(l)) return false; // NAT64 (can embed private IPv4)
    if (/^2001:(0?db8)?:/.test(l)) return false; // documentation
    return true;
  }
  return false;
}

// Connection-time check. undici calls this for every connection, so the address that was checked
// is the one that gets connected to. A DNS change between checks cannot slip a private address in.
const checkedLookup = (
  hostname: string,
  options: { all?: boolean },
  callback: (err: Error | null, address: unknown, family?: number) => void,
) => {
  dns
    .lookup(hostname, { all: true })
    .then((addrs) => {
      if (addrs.length === 0 || addrs.some((a) => !isPublicAddress(a.address))) {
        callback(new Error("endpoint resolves to a private or reserved address"), null);
        return;
      }
      if (options.all) {
        callback(null, addrs);
      } else {
        callback(null, addrs[0].address, addrs[0].family);
      }
    })
    .catch((err: Error) => callback(err, null));
};

const publicAgent = new Agent({ connect: { lookup: checkedLookup as never, timeout: REQUEST_TIMEOUT_MS } });
const localAgent = new Agent({ connect: { timeout: REQUEST_TIMEOUT_MS } });

// fetch for endpoints: never follows redirects, and every connection is checked.
export function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // undici does not run the lookup hook for IP literals, so refuse them here.
  if (net.isIP(host) && !isPublicAddress(host) && !(ALLOW_LOCAL && isLocal)) {
    return Promise.reject(new Error("endpoint is a private or reserved address"));
  }
  const dispatcher = ALLOW_LOCAL && isLocal ? localAgent : publicAgent;
  return undiciFetch(url, { ...(init as object), redirect: "error", dispatcher } as never) as unknown as Promise<Response>;
}
