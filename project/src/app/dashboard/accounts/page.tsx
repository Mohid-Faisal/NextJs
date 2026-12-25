"use client";

import Link from "next/link";
import { Book, BookOpen, CreditCard, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/dashboard";

const MODULES = [
  { href: "/dashboard/accounts/invoices", title: "Invoices", desc: "Create, view, and manage shipment invoices.", Icon: FileText },
  { href: "/dashboard/accounts/payments", title: "Payments", desc: "Record and reconcile customer/vendor payments.", Icon: CreditCard },
  { href: "/dashboard/accounts/ledger", title: "Ledger", desc: "See account balances and transaction history.", Icon: Book },
  { href: "/dashboard/accounts/account-books", title: "Account Books", desc: "View journal entries filtered by account or category.", Icon: BookOpen },
] as const;

export default function AccountsHomePage() {
  return (
    <div className="p-6 sm:p-10 max-w-7xl mx-auto bg-white dark:bg-zinc-900">
      <PageHeader title="Accounts" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {MODULES.map(({ href, title, desc, Icon }) => (
          <Card key={href} className="border-gray-200 dark:border-gray-700">
            <CardContent className="p-6 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-300">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-semibold">{title}</h3>
              </div>
              <p className="text-sm text-muted-foreground">{desc}</p>
              <Button asChild className="w-fit"><Link href={href}>Open {title}</Link></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
