/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Required by @opennextjs/cloudflare so Next emits the standalone server it patches/bundles.
  output: "standalone",
  webpack: (config) => {
    // wagmi/connectors re-exports the Base Account connector, which dynamically imports
    // @base-org/account -> @coinbase/cdp-sdk -> optional @x402/* peers that are not installed.
    // Taojia only offers browser-injected (+ optional WalletConnect) wallets, so stub it out.
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "@base-org/account": false,
      // Optional peers of connectors we do not offer (MetaMask RN storage, pino dev printer).
      "@react-native-async-storage/async-storage": false,
      "pino-pretty": false,
    };
    return config;
  },
};

export default nextConfig;
