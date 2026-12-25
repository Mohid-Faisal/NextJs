"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";

export const staggerContainer = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

export const fadeUpItem = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5 } },
};

export function MarketingHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} className="relative bg-gradient-to-r from-[#1a365d] to-[#2E7D7D] text-white py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }} className="max-w-3xl mx-auto text-center">
          <h1 className="text-4xl md:text-5xl font-bold mb-6">{title}</h1>
          <p className="text-xl opacity-90">{subtitle}</p>
        </motion.div>
      </div>
    </motion.section>
  );
}

export function MarketingCta({ title, subtitle, contained = false }: { title: string; subtitle: string; contained?: boolean }) {
  const inner = (
    <>
      <h2 className="text-3xl md:text-4xl font-bold mb-4">{title}</h2>
      <p className="text-xl mb-8 opacity-90 max-w-2xl mx-auto">{subtitle}</p>
      <div className="flex gap-4 justify-center flex-wrap">
        <Link href="/contact">
          <Button size="lg" className="bg-[#fbbf24] hover:bg-[#f59e0b] text-white border-0 hover:scale-105 transition-transform">Contact Us</Button>
        </Link>
        <Link href="/tracking">
          <Button size="lg" variant="outline" className="bg-white/20 text-white hover:bg-white/30 border-white hover:scale-105 transition-transform">Track Package</Button>
        </Link>
      </div>
    </>
  );

  if (contained) {
    return (
      <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="bg-gradient-to-r from-[#1a365d] to-[#2E7D7D] rounded-xl p-8 md:p-12 text-center text-white shadow-2xl">
        {inner}
      </motion.div>
    );
  }
  return (
    <motion.section initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="py-20 bg-gradient-to-r from-[#1a365d] to-[#2E7D7D] text-white">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">{inner}</div>
    </motion.section>
  );
}
