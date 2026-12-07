/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@silkrail/shared"],
  webpack(config) {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".js", ".ts", ".tsx"],
    };
    return config;
  },
};

export default nextConfig;
