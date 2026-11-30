import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
