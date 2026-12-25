"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Mail, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardFrame, IconInputField, PasswordInputWithStrength } from "@/components/shared/AuthShell";

export default function LoginClient() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const errorParam = searchParams.get("error");
    if (!errorParam) return;
    toast.error(
      errorParam === "org-suspended"
        ? "Your organization has been suspended. Contact support."
        : decodeURIComponent(errorParam)
    );
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.authenticated) router.push("/dashboard");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!form.email || !form.password) return toast.error("Please fill in all fields.");
    setLoading(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (response.ok) {
        toast.success("Login successful!");
        router.push("/dashboard");
      } else {
        toast.error(data.message || "Login failed.");
      }
    } catch (err) {
      console.error("Login error:", err);
      toast.error("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardFrame title="Log in" googleLabel="Sign in with Google" onGoogleClick={() => (window.location.href = "/api/auth/google")}>
      <form onSubmit={handleLogin} className="space-y-4">
        <IconInputField
          id="email"
          name="email"
          type="email"
          label="Email address"
          value={form.email}
          onChange={handleChange}
          placeholder="name@company.com"
          icon={Mail}
        />
        <PasswordInputWithStrength id="password" name="password" label="Password" value={form.password} onChange={handleChange} />
        <div className="text-left pt-1">
          <Link href="/auth/reset-password" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button
          type="submit"
          disabled={loading}
          className="w-full h-11 text-sm bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold rounded-xl shadow-md shadow-indigo-500/10 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center"
        >
          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Log in"}
        </Button>
        <p className="text-sm text-center pt-4 text-slate-500 dark:text-slate-400 font-medium">
          Don&apos;t have an account?{" "}
          <Link href="/auth/signup" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
            Sign Up
          </Link>
        </p>
      </form>
    </AuthCardFrame>
  );
}
