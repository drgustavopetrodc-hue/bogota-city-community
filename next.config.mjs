/ @type {import("next").NextConfig} */rnconst nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: ".rbxcdn.com" },
      { protocol: "https", hostname: "cdn.discordapp.com" },
      { protocol: "https", hostname: "placehold.co" }
    ]
  }
};
export default nextConfig;