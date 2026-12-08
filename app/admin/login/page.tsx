"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { motion } from "framer-motion";
import { UnlisteddLockup, UnlisteddSymbol } from "@/components/brand/UnlisteddLogo";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    setLoading(false);
    if (res?.error) {
      setError("Invalid email or password.");
      return;
    }
    router.push("/admin/dashboard");
    router.refresh();
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-500 px-4 py-10">
      {/* Oversized, near-invisible maze behind the card — the brand book's
          cover treatment (p.00). Decorative only. */}
      <UnlisteddSymbol className="pointer-events-none absolute left-1/2 top-1/2 h-[120vh] w-auto -translate-x-1/2 -translate-y-1/2 text-white/[0.04]" />
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-[380px]"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <UnlisteddLockup title="UNLISTEDD — Few Know. Fewer Enter." className="h-auto w-[132px] text-gold-500" />
          <h1 className="mt-6 font-display text-xl font-semibold uppercase tracking-[0.18em] text-mist-100">Admin</h1>
          <p className="mt-1 text-sm text-blush-300">Sign in to manage your events</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl2 border border-gold-500/30 bg-mist-50 p-6 shadow-xl shadow-black/20"
        >
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Email address</label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Password</label>
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••"
              />
            </div>
          </div>

          {error && (
            <p className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>
          )}

          <Button type="submit" loading={loading} className="mt-5 w-full justify-center">
            Sign in <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-blush-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Secured administrator access
        </div>
      </motion.div>
    </div>
  );
}
