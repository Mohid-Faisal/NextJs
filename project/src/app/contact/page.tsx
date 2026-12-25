"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Mail, Phone, MapPin, Clock, Send } from "lucide-react";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { MarketingHero } from "@/components/shared/MarketingShell";

const INITIAL_FORM = { name: "", email: "", phone: "", subject: "", message: "" };
const CONTACT_INFO = [
  { icon: Phone, title: "Phone", content: "+92 33 9898 4321", link: "tel:+923398984321" },
  { icon: Mail, title: "Email", content: "support@psswwe.com", link: "mailto:support@psswwe.com" },
  { icon: MapPin, title: "Address", content: "Office 1208, 12th Floor, Al Hafeez Heights,\nGalib Road, Lahore 54660, PK", link: null },
  { icon: Clock, title: "Business Hours", content: "Monday - Friday: 9:00 AM - 6:00 PM\nSaturday: 10:00 AM - 4:00 PM\nSunday: Closed", link: null },
];
const FORM_FIELDS: { name: keyof typeof INITIAL_FORM; label: string; placeholder: string; type?: string; required?: boolean }[] = [
  { name: "name", label: "Name *", placeholder: "Your full name", required: true },
  { name: "email", label: "Email *", placeholder: "your.email@example.com", type: "email", required: true },
  { name: "phone", label: "Phone", placeholder: "+92 300 000 0000", type: "tel" },
  { name: "subject", label: "Subject", placeholder: "What is this regarding?" },
];

export default function ContactPage() {
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) return toast.error("Please fill in all required fields");
    setLoading(true);
    setTimeout(() => {
      toast.success("Thank you for your message! We'll get back to you soon.");
      setFormData(INITIAL_FORM);
      setLoading(false);
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <MarketingHero title="Contact Us" subtitle="Have a question or need assistance? We're here to help. Get in touch with our team." />
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-6">
            {CONTACT_INFO.map(({ icon: Icon, title, content, link }, idx) => (
              <motion.div key={title} initial={{ opacity: 0, x: -30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: idx * 0.1, duration: 0.5 }} whileHover={{ scale: 1.02, y: -5 }}>
                <Card className="border-0 shadow-lg hover:shadow-xl transition-all duration-300">
                  <CardContent className="p-6 flex items-start gap-4">
                    <div className="w-12 h-12 bg-[#1a365d]/10 rounded-lg flex items-center justify-center shrink-0"><Icon className="w-6 h-6 text-[#1a365d]" /></div>
                    <div>
                      <h3 className="font-semibold text-gray-900 dark:text-white mb-1">{title}</h3>
                      {link ? (
                        <a href={link} className="text-gray-600 dark:text-gray-400 hover:text-[#1a365d] dark:hover:text-[#2E7D7D] transition-colors">{content}</a>
                      ) : (
                        <p className="text-gray-600 dark:text-gray-400 whitespace-pre-line">{content}</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          <motion.div initial={{ opacity: 0, x: 30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="lg:col-span-2">
            <Card className="border-0 shadow-xl">
              <CardHeader className="bg-gradient-to-r from-[#1a365d] to-[#2E7D7D] text-white rounded-t-lg"><CardTitle className="text-white">Send us a Message</CardTitle></CardHeader>
              <CardContent className="p-6">
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {FORM_FIELDS.map((f) => (
                      <div key={f.name} className="space-y-2">
                        <Label htmlFor={f.name}>{f.label}</Label>
                        <Input id={f.name} name={f.name} type={f.type ?? "text"} value={formData[f.name]} onChange={handleChange} required={f.required} placeholder={f.placeholder} className="border-gray-300 focus:border-[#1a365d] focus:ring-[#1a365d]" />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="message">Message *</Label>
                    <Textarea id="message" name="message" value={formData.message} onChange={handleChange} required rows={6} placeholder="Tell us how we can help you..." className="border-gray-300 focus:border-[#1a365d] focus:ring-[#1a365d]" />
                  </div>
                  <Button type="submit" disabled={loading} size="lg" className="w-full bg-[#fbbf24] hover:bg-[#f59e0b] text-white border-0 hover:scale-105 transition-transform">
                    {loading ? "Sending..." : <><Send className="w-5 h-5 mr-2" />Send Message</>}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
