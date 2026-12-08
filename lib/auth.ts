import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { checkRateLimit } from "./rate-limit";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 }, // 8 hour sessions
  pages: {
    signIn: "/admin/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = credentials.email.toLowerCase().trim();
        // R2-06/authentication matrix: no other brute-force protection exists
        // on this credential (email+password) login — keyed on the attempted
        // email so it can't be sidestepped by rotating IPs, at a cap loose
        // enough that a real admin mistyping their password never hits it.
        const limit = await checkRateLimit("admin-login", email, 10, 15 * 60);
        if (!limit.ok) return null;

        const admin = await prisma.admin.findUnique({
          where: { email },
        });
        if (!admin) return null;

        const valid = await bcrypt.compare(credentials.password, admin.passwordHash);
        if (!valid) return null;

        return { id: admin.id, email: admin.email, name: admin.name || admin.email };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.adminId = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = token.adminId as string;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
