import { type FormEvent, useState } from "react";
import { DEMO_PASSWORD, DEMO_USERS } from "../shared/demo";
import type { User } from "../shared/types";
import { api, errorMessage } from "./api";
import { Avatar } from "./Avatar";
import { FolderArt } from "./FolderArt";
import { Logo } from "./Logo";

export function SignIn({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(withEmail: string, withPassword: string) {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await api.signIn(withEmail, withPassword));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void signIn(email, password);
  }

  return (
    <main className="sign-in">
      <header>
        <Logo />
        <FolderArt palette="forest" mark="M5 12.500 10 17.500 19.500 7" />
        <h1>Write, import and share team documents</h1>
      </header>
      <div className="sign-in-options">
        <section aria-labelledby="demo-heading">
          <h2 id="demo-heading">Continue as a demo teammate</h2>
          <ul className="demo-users">
            {DEMO_USERS.map((user) => (
              <li key={user.id}>
                <button disabled={busy} onClick={() => void signIn(user.email, DEMO_PASSWORD)}>
                  <Avatar user={user} />
                  <span>
                    <strong>{user.name}</strong>
                    <span className="muted">{user.email}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">
            To try sharing, open a private window and sign in there as someone else.
          </p>
        </section>

        <form onSubmit={submit} aria-label="Sign in with email">
          <h2>Or sign in with email</h2>
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <p className="muted small">
            Every demo account uses the password <code>{DEMO_PASSWORD}</code>.
          </p>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            Sign in
          </button>
        </form>
      </div>
    </main>
  );
}
