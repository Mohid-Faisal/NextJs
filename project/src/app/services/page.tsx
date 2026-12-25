"use client";

import { Package, Truck, Globe, Clock, Shield, HeadphonesIcon, DollarSign, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { motion } from "framer-motion";
import { MarketingHero, MarketingCta, staggerContainer, fadeUpItem } from "@/components/shared/MarketingShell";

const SERVICES = [
  { icon: Package, title: "Express Delivery", description: "Fast and secure express delivery services to over 100+ countries worldwide. Get your packages delivered quickly and safely.", features: ["International express shipping", "Real-time tracking", "Insurance options available", "Customs clearance support"], tone: "bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400" },
  { icon: Truck, title: "Freight Services", description: "Reliable freight and cargo services for businesses of all sizes. We handle everything from small parcels to large shipments.", features: ["Full truckload (FTL) services", "Less than truckload (LTL) services", "Warehousing solutions", "Supply chain management"], tone: "bg-green-100 dark:bg-green-900 text-green-600 dark:text-green-400" },
  { icon: Globe, title: "International Shipping", description: "Seamless international shipping with comprehensive customs clearance support. We make global shipping simple.", features: ["Worldwide coverage", "Customs documentation", "Duty and tax calculation", "Multi-currency support"], tone: "bg-purple-100 dark:bg-purple-900 text-purple-600 dark:text-purple-400" },
  { icon: Clock, title: "Same-Day Delivery", description: "Urgent delivery options available for time-sensitive shipments. When you need it fast, we deliver.", features: ["Same-day local delivery", "Next-day international", "Time-definite delivery", "Priority handling"], tone: "bg-orange-100 dark:bg-orange-900 text-orange-600 dark:text-orange-400" },
  { icon: Shield, title: "Secure Packaging", description: "Professional packaging services to ensure your items arrive safely. We use the best materials and techniques.", features: ["Custom packaging solutions", "Fragile item handling", "Climate-controlled storage", "Quality assurance"], tone: "bg-red-100 dark:bg-red-900 text-red-600 dark:text-red-400" },
  { icon: DollarSign, title: "Competitive Rates", description: "Affordable shipping rates without compromising on quality. Get the best value for your shipping needs.", features: ["Volume discounts", "Flexible pricing", "No hidden fees", "Price match guarantee"], tone: "bg-cyan-100 dark:bg-cyan-900 text-cyan-600 dark:text-cyan-400" },
  { icon: HeadphonesIcon, title: "24/7 Support", description: "Round-the-clock customer support to assist you whenever you need help. We're always here for you.", features: ["24/7 customer service", "Multi-language support", "Live chat available", "Dedicated account managers"], tone: "bg-pink-100 dark:bg-pink-900 text-pink-600 dark:text-pink-400" },
  { icon: Zap, title: "Real-Time Tracking", description: "Track your shipments in real-time with our advanced tracking system. Know exactly where your package is at all times.", features: ["Live shipment tracking", "SMS and email notifications", "Delivery confirmation", "Mobile app access"], tone: "bg-yellow-100 dark:bg-yellow-900 text-yellow-600 dark:text-yellow-400" },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <MarketingHero title="Our Services" subtitle="Comprehensive courier and logistics solutions tailored to meet your shipping needs. From express delivery to freight services, we've got you covered." />
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true }} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
            {SERVICES.map(({ icon: Icon, title, description, features, tone }) => (
              <motion.div key={title} variants={fadeUpItem} whileHover={{ y: -8, scale: 1.02 }} transition={{ type: "spring", stiffness: 300 }}>
                <Card className="hover:shadow-2xl transition-all duration-300 border-0 shadow-md h-full">
                  <CardContent className="p-6">
                    <div className={`w-12 h-12 ${tone} rounded-lg flex items-center justify-center mb-4`}><Icon className="w-6 h-6" /></div>
                    <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{title}</h3>
                    <p className="text-gray-600 dark:text-gray-400 mb-4 text-sm">{description}</p>
                    <ul className="space-y-2">
                      {features.map((f) => (
                        <li key={f} className="text-sm text-gray-500 dark:text-gray-400 flex items-start">
                          <span className="text-[#1a365d] mr-2 font-bold">✓</span>{f}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
          <MarketingCta contained title="Ready to Get Started?" subtitle="Contact us today to learn more about our services and get a custom quote for your shipping needs." />
        </div>
      </section>
    </div>
  );
}
