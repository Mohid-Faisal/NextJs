"use client";

import Image from "next/image";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle, Users, Award, Globe, TrendingUp, Heart } from "lucide-react";
import { motion } from "framer-motion";
import { MarketingHero, MarketingCta, staggerContainer, fadeUpItem } from "@/components/shared/MarketingShell";

const VALUES = [
  { icon: CheckCircle, title: "Reliability", description: "We deliver on our promises, every single time. Your trust is our commitment." },
  { icon: TrendingUp, title: "Excellence", description: "Continuous improvement and innovation drive everything we do." },
  { icon: Heart, title: "Customer First", description: "Your satisfaction is our top priority. We go above and beyond for our customers." },
  { icon: Globe, title: "Global Reach", description: "Connecting the world through seamless logistics and shipping solutions." },
];
const STATS = [
  { number: "100+", label: "Countries Served" }, { number: "50K+", label: "Happy Customers" },
  { number: "1M+", label: "Packages Delivered" }, { number: "24/7", label: "Customer Support" },
];
const STORY = [
  "PSS Worldwide was founded with a simple mission: to make international shipping fast, reliable, and affordable for everyone. What started as a small courier service has grown into a trusted logistics partner serving customers across the globe.",
  "Over the years, we've built a reputation for excellence by consistently delivering on our promises. Our team of experienced professionals works tirelessly to ensure that every package is handled with care and delivered on time.",
  "Today, we're proud to serve thousands of customers worldwide, from individuals sending personal packages to businesses managing complex supply chains. Our commitment to innovation and customer satisfaction continues to drive us forward.",
];
const PILLARS = [
  { icon: Award, title: "Our Mission", description: "To provide world-class courier and logistics services that connect people and businesses across the globe, making international shipping accessible, reliable, and affordable for everyone." },
  { icon: Users, title: "Our Vision", description: "To become the most trusted and innovative logistics partner globally, recognized for our commitment to excellence, customer satisfaction, and sustainable business practices." },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <MarketingHero title="About PSS Worldwide" subtitle="Leading the way in courier and logistics services with innovation, reliability, and customer-centric solutions." />

      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="container mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <motion.div initial={{ opacity: 0, x: -50 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }}>
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white mb-6">Our Story</h2>
            {STORY.map((text, idx) => (
              <p key={idx} className={`text-lg text-gray-600 dark:text-gray-400 ${idx === STORY.length - 1 ? "mb-6" : "mb-4"}`}>{text}</p>
            ))}
          </motion.div>
          <motion.div initial={{ opacity: 0, x: 50 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="relative h-96 rounded-xl overflow-hidden shadow-2xl">
            <Image src="/truck.jpg" alt="Our Story" fill className="object-cover" />
          </motion.div>
        </div>
      </section>

      <section className="py-20 bg-white dark:bg-gray-800">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true }} className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {STATS.map((stat, idx) => (
              <motion.div key={stat.label} variants={fadeUpItem} whileHover={{ scale: 1.1 }} className="text-center">
                <motion.div initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ delay: idx * 0.1, type: "spring", stiffness: 200 }} className="text-4xl md:text-5xl font-bold text-[#1a365d] dark:text-[#2E7D7D] mb-2">
                  {stat.number}
                </motion.div>
                <div className="text-gray-600 dark:text-gray-400 font-medium">{stat.label}</div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="container mx-auto">
          <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white mb-4">Our Values</h2>
            <p className="text-lg text-gray-600 dark:text-gray-400 max-w-2xl mx-auto">The principles that guide everything we do</p>
          </motion.div>
          <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true }} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {VALUES.map(({ icon: Icon, title, description }) => (
              <motion.div key={title} variants={fadeUpItem} whileHover={{ y: -8, scale: 1.02 }}>
                <Card className="hover:shadow-xl transition-all duration-300 border-0 shadow-md">
                  <CardContent className="p-6 text-center">
                    <motion.div whileHover={{ rotate: 360 }} transition={{ duration: 0.6 }} className="w-16 h-16 bg-[#1a365d]/10 dark:bg-[#2E7D7D]/20 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Icon className="w-8 h-8 text-[#1a365d] dark:text-[#2E7D7D]" />
                    </motion.div>
                    <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{title}</h3>
                    <p className="text-gray-600 dark:text-gray-400">{description}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <section className="py-20 bg-white dark:bg-gray-800">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-4xl">
          <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true }} className="grid grid-cols-1 md:grid-cols-2 gap-12">
            {PILLARS.map(({ icon: Icon, title, description }) => (
              <motion.div key={title} variants={fadeUpItem}>
                <Card className="border-0 shadow-xl hover:shadow-2xl transition-shadow">
                  <CardContent className="p-8">
                    <motion.div whileHover={{ scale: 1.1, rotate: 5 }} className="w-12 h-12 bg-[#1a365d]/10 dark:bg-[#2E7D7D]/20 rounded-lg flex items-center justify-center mb-4">
                      <Icon className="w-6 h-6 text-[#1a365d] dark:text-[#2E7D7D]" />
                    </motion.div>
                    <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">{title}</h3>
                    <p className="text-gray-600 dark:text-gray-400">{description}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <MarketingCta title="Join Thousands of Satisfied Customers" subtitle="Experience the difference of working with a trusted logistics partner. Get started today!" />
    </div>
  );
}
