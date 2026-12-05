import { NextAuthOptions } from "next-auth";
import DiscordProvider from "next-auth/providers/discord";
rnexport const authOptions: NextAuthOptions = {
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID!,
      clientSecret: process.env.DISCORD_CLIENT_SECRET!,
      authorization: { params: { scope: "identify" } },
    }),
  ],
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        token.discordId = (profile as any).id;
        token.discordTag = (profile as any).username;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).discordId = token.discordId;
        (session.user as any).discordTag = token.discordTag;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};