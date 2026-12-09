"use client";

import Link from "next/link";
import { ArrowUpRight, LucideIcon } from "lucide-react";
import { motion } from "framer-motion";

export function QuickAction({
  href,
  label,
  icon: Icon,
  index = 0,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  index?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.05 }}
    >
      <Link
        href={href}
        className="group flex items-center gap-3 rounded-md border border-mist-200 bg-white px-4 py-3.5 transition-colors duration-200 hover:border-gold-500/60"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-mist-300 text-brand-500 transition-colors group-hover:border-brand-500 group-hover:bg-brand-500 group-hover:text-gold-400">
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <span className="flex-1 text-[13px] font-medium text-ink-900">{label}</span>
        <ArrowUpRight className="h-3.5 w-3.5 text-ink-500/50 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-gold-600" />
      </Link>
    </motion.div>
  );
}
