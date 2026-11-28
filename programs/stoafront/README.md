# Stoafront Anchor program

## Deployment

- **Program ID:** `9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1`
- **Cluster:** Solana devnet only
- **Deploy transaction:** Not available. Deployment was not attempted because the workspace had less than 500 MiB free before a build could safely run.
- **Explorer link:** Not available until a devnet deployment transaction exists.

## Test result

Tests were not run. The local-validator build and JavaScript dependencies were not installed because they would take the filesystem below the required 500 MiB free-space cutoff.

The test uses a freshly created local Token Program mint and token accounts. It compiles the program with the `local-test` feature, which relaxes only the fixed devnet-mint check for the local-validator test. A regular `anchor build` keeps the production restriction to devnet USDC mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.

## Rebuild and rerun

After freeing sufficient disk space:

```sh
# Install test-only JavaScript dependencies. This creates ignored tests/node_modules/.
pnpm --dir tests install

# Build the production devnet program with Rust stable.
NO_DNA=1 anchor build

# Run the local-validator integration suite using its local test mint.
NO_DNA=1 anchor test --provider.cluster localnet --validator legacy -- --features local-test

# Deploy the production build to devnet using the dedicated payer and upgrade authority.
NO_DNA=1 anchor deploy --provider.cluster devnet \
  --provider.wallet /Users/huc/.config/solana/stoafront-devnet.json
```

After deployment, replace the two unavailable deployment fields above with the transaction signature and:

```text
https://explorer.solana.com/tx/<signature>?cluster=devnet
```
