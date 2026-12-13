import { useId, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";

import { authPath, safeNextPath } from "./redirect";
import { useCurrentUser, useLogin, useRegister } from "./useAuth";
import { Spinner } from "../../components/Spinner";
import { TEST_ACCOUNT } from "../../config";
import { useDocumentTitle } from "../../lib/useDocumentTitle";

const MIN_PASSWORD_LENGTH = 8; // the API's rule; checked here too so the browser can say so before submitting

/** Everything that differs between the two pages. */
const copy = {
  login: {
    title: "Sign in",
    switchPrompt: "New here?",
    switchLabel: "Create an account",
    switchTo: "/register",
    submit: "Sign in",
    pending: "Signing in…",
  },
  register: {
    title: "Create an account",
    switchPrompt: "Already have an account?",
    switchLabel: "Sign in",
    switchTo: "/login",
    submit: "Create account",
    pending: "Creating your account…",
  },
} as const;

type Mode = keyof typeof copy;

export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

/** The email + password form. Sign-in and registration share it; only texts and the API call differ. */
function AuthForm({ mode }: { mode: Mode }) {
  const text = copy[mode];
  useDocumentTitle(text.title);

  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get("next");
  const next = safeNextPath(nextParam);

  const currentUser = useCurrentUser();
  const login = useLogin();
  const register = useRegister();
  const mutation = mode === "login" ? login : register;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const ids = { title: useId(), email: useId(), password: useId(), hint: useId(), error: useId() };

  // Signed in, either already or just now: continue to the page that sent the user here.
  // A successful submit puts the user in the cache, which re-renders this and redirects.
  if (currentUser.data) {
    return <Navigate to={next} replace />;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    mutation.mutate({ email, password });
  }

  // Keep ?next= when switching between sign-in and register.
  const switchLink = nextParam ? authPath(text.switchTo, next) : text.switchTo;
  const errorMessage = mutation.isError ? mutation.error.message : null;

  return (
    <section className="bg-form-panel p-8 shadow-2xl shadow-black/40" aria-labelledby={ids.title}>
      <h1 id={ids.title} className="text-2xl font-extrabold">
        {text.title}
      </h1>
      <p className="mt-1 text-sm font-semibold text-text-muted">
        {text.switchPrompt}{" "}
        <Link to={switchLink} className="text-accent hover:underline">
          {text.switchLabel}
        </Link>
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor={ids.email} className="text-sm font-semibold">
            Email
          </label>
          <input
            id={ids.email}
            type="email"
            name="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-describedby={describedBy(errorMessage && ids.error)}
            className="mt-1.5 h-12 w-full rounded-field bg-form-field px-4 placeholder:text-text-subtle"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label htmlFor={ids.password} className="text-sm font-semibold">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id={ids.password}
              type={showPassword ? "text" : "password"}
              name="password"
              // Tells password managers whether to fill a saved password or offer to generate a new one.
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={mode === "register" ? MIN_PASSWORD_LENGTH : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={describedBy(mode === "register" && ids.hint, errorMessage && ids.error)}
              className="h-12 w-full rounded-field bg-form-field pr-20 pl-4"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-controls={ids.password}
              className="absolute top-1/2 right-2 -translate-y-1/2 px-2 py-1 text-xs font-bold text-text-muted uppercase hover:text-text"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          {mode === "register" && (
            <p id={ids.hint} className="mt-1.5 text-xs text-text-muted">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
          )}
        </div>

        {errorMessage && (
          <p id={ids.error} role="alert" className="rounded-field border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-semibold">
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={mutation.isPending}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-button bg-accent font-bold text-on-accent hover:bg-accent-hover transition-colors disabled:cursor-wait disabled:opacity-80"
        >
          {mutation.isPending ? (
            <>
              <Spinner label={text.pending} tone="onAccent" className="size-5" />
              <span aria-hidden="true">{text.pending}</span>
            </>
          ) : (
            text.submit
          )}
        </button>
      </form>

      {mode === "login" && (
        <TestAccountNote
          onUse={() => {
            setEmail(TEST_ACCOUNT.email);
            setPassword(TEST_ACCOUNT.password);
          }}
        />
      )}
    </section>
  );
}

/** The shared test account's details, and a button that fills them into the form. */
function TestAccountNote({ onUse }: { onUse: () => void }) {
  return (
    <aside className="mt-6 border border-border p-4 text-sm" aria-label="Test account">
      <p className="font-bold">Just looking around? Use the test account</p>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
        <dt className="text-text-muted">Email</dt>
        <dd className="font-mono select-all">{TEST_ACCOUNT.email}</dd>
        <dt className="text-text-muted">Password</dt>
        <dd className="font-mono select-all">{TEST_ACCOUNT.password}</dd>
      </dl>
      <p className="mt-2 text-xs text-text-muted">
        Anyone can sign in with it, so other visitors may see its orders. Payments are in test mode.
      </p>
      <button
        type="button"
        onClick={onUse}
        className="mt-3 rounded-button border border-text px-4 py-1.5 text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
      >
        Fill in test account
      </button>
    </aside>
  );
}

/** Joins the ids of the texts that describe a field, skipping the ones not shown. */
function describedBy(...ids: (string | false | null)[]): string | undefined {
  const shown = ids.filter(Boolean);
  return shown.length > 0 ? shown.join(" ") : undefined;
}
