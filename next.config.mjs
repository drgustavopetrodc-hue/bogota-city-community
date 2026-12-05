/ @type {import("next").NextConfig} */
const nextConfig = {
  images: {
    remotePatte
s: [
      { protocol: "https", hostname: ".rbxcdn.com" },
      { protocol: "https", hostname: "cdn.discordapp.com" },
      { protocol: "https", hostname: "placehold.co" }
    ]
  }
};
export default nextConfig;