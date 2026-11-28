import { useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";

const DEVNET_CHAIN = "solana:devnet";

interface ConnectFeature {
  "standard:connect": { connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }> };
}
interface DisconnectFeature {
  "standard:disconnect": { disconnect: () => Promise<void> };
}

function isSolanaWallet(wallet: Wallet): boolean {
  return wallet.chains.some((c) => c.startsWith("solana:")) && "standard:connect" in wallet.features;
}

function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

// Connects a Solana wallet through the wallet standard. Signs nothing and stores nothing.
// The address is shown in the header and kept only in component state.
export function WalletButton({ onConnected }: { onConnected?: () => void } = {}) {
  const [wallets, setWallets] = useState<Wallet[]>(() => getWallets().get().filter(isSolanaWallet));
  const [connected, setConnected] = useState<{ wallet: Wallet; account: WalletAccount } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const registry = getWallets();
    const sync = () => setWallets(registry.get().filter(isSolanaWallet));
    const offRegister = registry.on("register", sync);
    const offUnregister = registry.on("unregister", sync);
    return () => {
      offRegister();
      offUnregister();
    };
  }, []);

  async function connect(wallet: Wallet) {
    setError(null);
    try {
      const feature = (wallet.features as unknown as ConnectFeature)["standard:connect"];
      const { accounts } = await feature.connect();
      const account = accounts[0];
      if (!account) {
        setError(`${wallet.name} returned no account`);
        return;
      }
      if (!account.chains.includes(DEVNET_CHAIN)) {
        setError(`${wallet.name} account is not set up for devnet. Switch the wallet to devnet.`);
      }
      setConnected({ wallet, account });
      setMenuOpen(false);
      onConnected?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect the wallet");
    }
  }

  async function disconnect() {
    if (connected && "standard:disconnect" in connected.wallet.features) {
      try {
        await (connected.wallet.features as unknown as DisconnectFeature)["standard:disconnect"].disconnect();
      } catch {
        // The app forgets the account either way.
      }
    }
    setConnected(null);
    setError(null);
  }

  if (connected) {
    return (
      <span className="wallet-connected">
        <span title={connected.account.address}>
          {connected.wallet.name} {shortAddress(connected.account.address)}
        </span>
        <button type="button" className="wallet-btn" onClick={disconnect}>
          Disconnect
        </button>
        {error && <span role="alert" className="wallet-error">{error}</span>}
      </span>
    );
  }

  if (wallets.length === 0) {
    return (
      <span className="wallet-empty">
        No Solana wallet found. Install Phantom or Solflare, then reload. Or continue as guest.
      </span>
    );
  }

  return (
    <span className="wallet-connect">
      <button
        type="button"
        className="wallet-btn"
        aria-expanded={menuOpen}
        // One wallet: open it straight away. Several: let the user choose.
        onClick={() => (wallets.length === 1 ? void connect(wallets[0]) : setMenuOpen((v) => !v))}
      >
        Connect wallet
      </button>
      {menuOpen && (
        <span className="wallet-menu" role="menu">
          {wallets.map((w) => (
            <button key={w.name} type="button" role="menuitem" className="wallet-btn" onClick={() => connect(w)}>
              {w.name}
            </button>
          ))}
        </span>
      )}
      {error && <span role="alert" className="wallet-error">{error}</span>}
    </span>
  );
}
