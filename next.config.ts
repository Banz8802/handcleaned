import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['@google-cloud/tasks'],
  async redirects() {
    return [
      {
        source: "/managerhand2507clean25",
        destination:
          "https://old.handcleaned.com.au/managerhand2507clean25/index.php",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
