"use client";
import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form action={action} className="w-full max-w-sm rounded-xl border border-stone-300 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold">Gus&apos;s Kennesaw · Social</h1>
        <p className="mt-1 text-sm text-stone-600">Sign in to create and approve posts.</p>
        <label className="mt-6 block text-sm font-semibold text-stone-700" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email"
          className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" />
        <label className="mt-4 block text-sm font-semibold text-stone-700" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password"
          className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" />
        {state.error && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{state.error}</p>}
        <button disabled={pending} className="mt-6 w-full rounded-md bg-stone-900 px-4 py-3 font-semibold text-white disabled:opacity-60">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
