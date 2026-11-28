# Kora paymaster (devnet)

Sponsors network fees for Stoafront leases, so a user needs USDC but no SOL.

- Live node: https://kora-production-f357923a.up.railway.app
- Fee payer: `2h5CDpYJYssPtCBe1j7gvv1Vgkps2tMtM6VkDquJaQVM` (devnet SOL only)
- Policy: free pricing; programs limited to System, SPL Token, ATA, Compute Budget, Memo and the Stoafront program; the fee payer cannot transfer SOL or tokens.

## Deploy

```bash
git clone --depth 1 https://github.com/solana-foundation/kora.git kora-src
mkdir -p kora-src/stoafront-config
cp infra/kora/kora.toml infra/kora/signers.toml kora-src/stoafront-config/
cp infra/kora/Dockerfile.stoafront kora-src/
cd kora-src && railway up --service kora
```

Railway variables: `RAILWAY_DOCKERFILE_PATH=Dockerfile.stoafront`, `RPC_URL=https://api.devnet.solana.com`, `KORA_SIGNER_PRIVATE_KEY` (secret, never committed).

The upstream `.dockerignore` excludes a root `kora.toml`, which is why the config lives in `stoafront-config/`.
