import { useState } from "react";
import { useWallet } from "./WalletContext";

function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

// Connects through the wallet standard. The shared context keeps only public account metadata;
// signing remains inside the browser wallet extension.
// `compact` keeps the no-wallet notice to a few words (header); the intro shows the full guidance.
export function WalletButton({ onConnected, compact = false }: { onConnected?: () => void; compact?: boolean } = {}) {
  const { wallets, connectedWallet, error, connect, disconnect, clearError } = useWallet();
  const [menuOpen, setMenuOpen] = useState(false);

  async function connectWallet(index: number) {
    const didConnect = await connect(wallets[index]);
    if (didConnect) {
      setMenuOpen(false);
      onConnected?.();
    }
  }

  if (connectedWallet) {
    return (
      <span className="wallet-connected">
        <span title={connectedWallet.address}>
          {connectedWallet.wallet.name} {shortAddress(connectedWallet.address)}
        </span>
        <button type="button" className="wallet-btn" onClick={() => void disconnect()}>
          Disconnect
        </button>
        {error && <span role="alert" className="wallet-error">{error}</span>}
      </span>
    );
  }

  if (wallets.length === 0) {
    return (
      <span className="wallet-empty" title="Install Phantom or Solflare, then reload. You can keep exploring as a guest.">
        {compact
          ? "No wallet detected"
          : "No Solana wallet found. Install Phantom or Solflare, then reload. Or continue as guest."}
      </span>
    );
  }

  return (
    <span className="wallet-connect">
      <button
        type="button"
        className="wallet-btn"
        aria-expanded={menuOpen}
        onClick={() => {
          clearError();
          if (wallets.length === 1) void connectWallet(0);
          else setMenuOpen((open) => !open);
        }}
      >
        Connect wallet
      </button>
      {menuOpen && (
        <span className="wallet-menu" role="menu">
          {wallets.map((wallet, index) => (
            <button key={wallet.name} type="button" role="menuitem" className="wallet-btn" onClick={() => void connectWallet(index)}>
              {wallet.name}
            </button>
          ))}
        </span>
      )}
      {error && <span role="alert" className="wallet-error">{error}</span>}
    </span>
  );
}
