import dns from "node:dns/promises";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { REQUEST_TIMEOUT_MS } from "./config.js";

// Set MCP_ALLOW_LOCAL=1 to allow http and loopback endpoints for local testing.
export const ALLOW_LOCAL = process.env.MCP_ALLOW_LOCAL === "1";

// Reserved and special-purpose ranges. Anything listed here is refused.
const RESERVED_V4 = new net.BlockList();
for (const subnet of [
  "0.0.0.0/8", // this network
  "10.0.0.0/8", // private
  "100.64.0.0/10", // CGNAT
  "127.0.0.0/8", // loopback
  "169.254.0.0/16", // link-local, cloud metadata
  "172.16.0.0/12", // private
  "192.0.0.0/24", // IETF protocol assignments
  "192.0.2.0/24", // TEST-NET-1
  "192.88.99.0/24", // 6to4 relay anycast
  "192.168.0.0/16", // private
  "198.18.0.0/15", // benchmarking
  "198.51.100.0/24", // TEST-NET-2
  "203.0.113.0/24", // TEST-NET-3
  "224.0.0.0/3", // multicast, reserved, broadcast
]) {
  const [addr, bits] = subnet.split("/");
  RESERVED_V4.addSubnet(addr, Number(bits), "ipv4");
}

// IPv6 is public only inside the global unicast block 2000::/3, and only outside these ranges.
// Anything else, including every IPv4-mapped or IPv4-compatible form, is refused.
const GLOBAL_UNICAST_V6 = new net.BlockList();
GLOBAL_UNICAST_V6.addSubnet("2000::", 3, "ipv6");

const RESERVED_V6 = new net.BlockList();
for (const subnet of [
  "2001::/23", // IETF protocol assignments (Teredo and others)
  "2001:db8::/32", // documentation
  "2002::/16", // 6to4, can embed an IPv4 address
  "64:ff9b::/96", // NAT64, can embed an IPv4 address
  "64:ff9b:1::/48", // local-use NAT64
  "3ffe::/16", // retired 6bone
]) {
  const [addr, bits] = subnet.split("/");
  RESERVED_V6.addSubnet(addr, Number(bits), "ipv6");
}

// True only for addresses that are public unicast. Deny by default.
export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return !RESERVED_V4.check(ip, "ipv4");
  if (net.isIPv6(ip)) {
    return GLOBAL_UNICAST_V6.check(ip, "ipv6") && !RESERVED_V6.check(ip, "ipv6");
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
// The x402 client passes a Request object, not a URL, so the Request is unpacked here.
export async function safeFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  if (input instanceof Request) {
    const body = input.method === "GET" || input.method === "HEAD" ? undefined : await input.arrayBuffer();
    return safeFetchUrl(input.url, { method: input.method, headers: input.headers, body, ...init });
  }
  return safeFetchUrl(String(input), init);
}

function safeFetchUrl(input: string, init: RequestInit): Promise<Response> {
  const url = new URL(input);
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // undici does not run the lookup hook for IP literals, so refuse them here.
  if (net.isIP(host) && !isPublicAddress(host) && !(ALLOW_LOCAL && isLocal)) {
    return Promise.reject(new Error("endpoint is a private or reserved address"));
  }
  const dispatcher = ALLOW_LOCAL && isLocal ? localAgent : publicAgent;
  return undiciFetch(url, { ...(init as object), redirect: "error", dispatcher } as never) as unknown as Promise<Response>;
}
