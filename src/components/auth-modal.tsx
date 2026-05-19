"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Lock, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (user: User) => void;
}) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Signed in");
        onClose();
        if (data.user && onSuccess) onSuccess(data.user);
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        toast.success("Account created", {
          description: "Check your email to confirm, then sign in.",
        });
        onClose();
        if (data.user && onSuccess) onSuccess(data.user);
      }
    } catch (error: any) {
      const msg: string = error?.message || "Authentication failed";
      if (msg.toLowerCase().includes("email logins are disabled")) {
        toast.error("Email login is disabled in Supabase", {
          description: "Dashboard → Authentication → Providers → Email → enable Email Signup.",
        });
        if (process.env.NODE_ENV === "development") {
          // Dev bypass — simulate a logged-in user for testing
          setTimeout(() => {
            toast.info("Dev mode: auth bypassed for testing.");
            onClose();
            if (onSuccess) {
              onSuccess({ id: "dev-user-001", email } as User);
            }
          }, 800);
        }
      } else {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm bg-white border-border shadow-lg">
        <DialogHeader className="space-y-1.5 pb-1">
          <DialogTitle className="text-lg font-semibold text-foreground">
            {isLogin ? "Sign in to Mailio" : "Create your account"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {isLogin
              ? "Free plan includes 15 analyses. Sign in to continue."
              : "Get started free — 15 analyses included, no credit card required."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleAuth} className="space-y-3 pt-1">
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              type="email"
              placeholder="you@company.com"
              className="pl-9 h-10 text-sm bg-background border-border"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              type="password"
              placeholder="••••••••"
              className="pl-9 h-10 text-sm bg-background border-border"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={isLogin ? "current-password" : "new-password"}
            />
          </div>

          <Button type="submit" className="w-full h-10 text-sm font-medium" disabled={loading}>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isLogin ? (
              "Sign In"
            ) : (
              "Create Account"
            )}
          </Button>
        </form>

        <div className="text-center pt-0.5">
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
            onClick={() => setIsLogin(!isLogin)}
          >
            {isLogin ? "No account? Sign up free" : "Already have an account? Sign in"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
