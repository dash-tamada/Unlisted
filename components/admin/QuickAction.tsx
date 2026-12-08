"use client";

import Link from "next/link";
import { LucideIcon } from "lucide-react";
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
        className="group flex items-center gap-3 rounded-xl2 border border-mist-200/70 bg-white px-4 py-4 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist-100 text-ink-700 transition-colors group-hover:bg-brand-500 group-hover:text-white">
          <Icon className="h-4.5 w-4.5" />
        </div>
        <span className="text-sm font-medium text-ink-900">{label}</span>
      </Link>
    </motion.div>
  );
}
