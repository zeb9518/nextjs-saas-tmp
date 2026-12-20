import { routes } from "./src/lib/routes";
export default {
  serverExternalPackages: ["pg", "ioredis"],
  transpilePackages: ["@emp/ui"],
  devIndicators: false,
  agentRules: false,
  async redirects() {
    return Object.entries(routes).map(([key, destination]) => ({
      source: "/dashboard/" + key,
      destination,
      permanent: false,
    }));
  },
};
