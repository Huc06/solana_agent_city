import { decodePaymentRequiredHeader } from "@x402/core/http";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { DEVNET_NETWORK, DEVNET_USDC_MINT } from "./config.js";

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface RequirementReport {
  ok: boolean;
  checks: Check[];
  requirement?: PaymentRequirements;
}

// Decode the 402 response. Returns null if the header is missing or malformed.
export function readPaymentRequired(headerValue: string | null): PaymentRequired | null {
  if (!headerValue) return null;
  try {
    return decodePaymentRequiredHeader(headerValue);
  } catch {
    return null;
  }
}

// Checks one 402 against the rules this wrapper enforces before it pays anything.
// Pure function: no network, no signing.
export function checkRequirements(
  pr: PaymentRequired | null,
  opts: { perCallCap: bigint; expectedPayTo?: string },
): RequirementReport {
  const checks: Check[] = [];
  const accepts = (pr as { accepts?: PaymentRequirements[] } | null)?.accepts ?? [];

  checks.push({
    name: "402 lists a payment option",
    ok: accepts.length > 0,
    detail: `${accepts.length} option(s)`,
  });

  const devnet = accepts.find((a) => a.network === DEVNET_NETWORK);
  checks.push({
    name: "devnet option present",
    ok: Boolean(devnet),
    detail: devnet ? DEVNET_NETWORK : "no option on devnet; this wrapper pays on devnet only",
  });
  if (!devnet) return { ok: false, checks };

  checks.push({
    name: "scheme is exact",
    ok: devnet.scheme === "exact",
    detail: devnet.scheme,
  });
  checks.push({
    name: "asset is devnet USDC",
    ok: devnet.asset === DEVNET_USDC_MINT,
    detail: devnet.asset,
  });

  let amount: bigint | null = null;
  if (typeof devnet.amount === "string" && /^\d+$/.test(devnet.amount)) {
    amount = BigInt(devnet.amount);
  }
  checks.push({
    name: "price within per-call cap",
    ok: amount !== null && amount > 0n && amount <= opts.perCallCap,
    detail: amount === null ? `bad amount "${devnet.amount}"` : `${amount} atomic (cap ${opts.perCallCap})`,
  });

  if (opts.expectedPayTo) {
    checks.push({
      name: "payTo matches the storefront record",
      ok: devnet.payTo === opts.expectedPayTo,
      detail: devnet.payTo,
    });
  }

  const ok = checks.every((c) => c.ok);
  return { ok, checks, requirement: devnet };
}
