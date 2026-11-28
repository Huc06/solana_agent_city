import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import type { ReadonlyUint8Array } from "@solana/kit";

export const DEVNET_CHAIN = "solana:devnet";

interface ConnectFeature {
  "standard:connect": {
    connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }>;
  };
}

interface DisconnectFeature {
  "standard:disconnect": { disconnect: () => Promise<void> };
}

export interface WalletSignTransactionFeature {
  signTransaction: (input: {
    transaction: ReadonlyUint8Array;
    account: WalletAccount;
    chain: typeof DEVNET_CHAIN;
  }) => Promise<readonly { signedTransaction: ReadonlyUint8Array }[]>;
}

export interface WalletSignAndSendTransactionFeature {
  signAndSendTransaction: (input: {
    transaction: ReadonlyUint8Array;
    account: WalletAccount;
    chain: typeof DEVNET_CHAIN;
  }) => Promise<readonly { signature: Uint8Array }[]>;
}

export interface ConnectedWallet {
  wallet: Wallet;
  account: WalletAccount;
  address: string;
  isDevnet: boolean;
  signTransaction?: WalletSignTransactionFeature;
  signAndSendTransaction?: WalletSignAndSendTransactionFeature;
}

interface WalletContextValue {
  wallets: Wallet[];
  connectedWallet: ConnectedWallet | null;
  error: string | null;
  connect: (wallet: Wallet) => Promise<boolean>;
  connectForLease: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  clearError: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

function isSolanaWallet(wallet: Wallet): boolean {
  return wallet.chains.some((chain) => chain.startsWith("solana:")) && "standard:connect" in wallet.features;
}

function walletFeatures(wallet: Wallet): Pick<ConnectedWallet, "signTransaction" | "signAndSendTransaction"> {
  const features = wallet.features as Record<string, unknown>;
  return {
    signTransaction: "solana:signTransaction" in features
      ? features["solana:signTransaction"] as WalletSignTransactionFeature
      : undefined,
    signAndSendTransaction: "solana:signAndSendTransaction" in features
      ? features["solana:signAndSendTransaction"] as WalletSignAndSendTransactionFeature
      : undefined,
  };
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallets, setWallets] = useState<Wallet[]>(() => getWallets().get().filter(isSolanaWallet));
  const [connectedWallet, setConnectedWallet] = useState<ConnectedWallet | null>(null);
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

  const value = useMemo<WalletContextValue>(() => {
    const connect = async (wallet: Wallet): Promise<boolean> => {
      setError(null);
      try {
        const feature = (wallet.features as unknown as ConnectFeature)["standard:connect"];
        const { accounts } = await feature.connect();
        const account = accounts[0];
        if (!account) {
          setError(`${wallet.name} returned no account`);
          return false;
        }
        const isDevnet = account.chains.includes(DEVNET_CHAIN);
        setConnectedWallet({
          wallet,
          account,
          address: account.address,
          isDevnet,
          ...walletFeatures(wallet),
        });
        if (!isDevnet) {
          setError(`${wallet.name} account is not set up for devnet. Switch the wallet to devnet.`);
        }
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not connect the wallet");
        return false;
      }
    };

    const connectForLease = async (): Promise<boolean> => {
      if (connectedWallet) return true;
      if (wallets.length === 1) return connect(wallets[0]);
      setError(wallets.length === 0 ? "No Solana wallet found" : "Choose a wallet in the header to continue.");
      return false;
    };

    const disconnect = async (): Promise<void> => {
      if (connectedWallet && "standard:disconnect" in connectedWallet.wallet.features) {
        try {
          await (connectedWallet.wallet.features as unknown as DisconnectFeature)["standard:disconnect"].disconnect();
        } catch {
          // Forget the wallet locally even if its extension cannot respond.
        }
      }
      setConnectedWallet(null);
      setError(null);
    };

    return { wallets, connectedWallet, error, connect, connectForLease, disconnect, clearError: () => setError(null) };
  }, [connectedWallet, wallets]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) throw new Error("useWallet must be used inside WalletProvider");
  return context;
}
