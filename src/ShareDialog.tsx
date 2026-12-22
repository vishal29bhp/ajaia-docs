import { Link2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import type { DocumentDetail, Share, ShareRole, User } from "../shared/types";
import { api, errorMessage } from "./api";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";

interface Props {
  document: DocumentDetail;
  onClose: () => void;
  onChanged: (sharedWith: number) => void;
}

export function ShareDialog({ document: doc, onClose, onChanged }: Props) {
  const [users, setUsers] = useState<User[]>([]);
  const [shares, setShares] = useState<Share[] | null>(null);
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([api.users(), api.listShares(doc.id)]).then(
      ([allUsers, currentShares]) => {
        setUsers(allUsers);
        setShares(currentShares);
      },
      (err: unknown) => setError(errorMessage(err)),
    );
  }, [doc.id]);

  async function update(change: Promise<Share[]>) {
    setBusy(true);
    setError(null);
    try {
      const next = await change;
      setShares(next);
      onChanged(next.length);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (!personId) return;
    void update(api.setShare(doc.id, personId, role)).then(() => setPersonId(""));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      setError("Your browser blocked copying. Copy the address from the address bar instead.");
    }
  }

  const available = users.filter(
    (user) => user.id !== doc.owner.id && !shares?.some((share) => share.user.id === user.id),
  );

  return (
    <Dialog title={`Share “${doc.title}”`} onClose={onClose}>
      <form className="share-form" onSubmit={add}>
        <select
          aria-label="Person"
          value={personId}
          disabled={shares === null || available.length === 0}
          onChange={(e) => setPersonId(e.target.value)}
        >
          <option value="">
            {shares !== null && available.length === 0 ? "Everyone has access" : "Choose a person"}
          </option>
          {available.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name} ({user.email})
            </option>
          ))}
        </select>
        <RoleSelect label="Access" value={role} onChange={setRole} />
        <button className="button primary" disabled={busy || !personId}>
          Share
        </button>
      </form>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <h3>People with access</h3>
      <ul className="people">
        <li>
          <Avatar user={doc.owner} />
          <span className="person">
            {doc.owner.name}
            <span className="muted small">{doc.owner.email}</span>
          </span>
          <span className="muted">Owner</span>
        </li>
        {shares?.map(({ user, role: current }) => (
          <li key={user.id}>
            <Avatar user={user} />
            <span className="person">
              {user.name}
              <span className="muted small">{user.email}</span>
            </span>
            <RoleSelect
              label={`Access for ${user.name}`}
              value={current}
              disabled={busy}
              onChange={(next) => void update(api.setShare(doc.id, user.id, next))}
            />
            <button
              className="button quiet"
              disabled={busy}
              aria-label={`Remove ${user.name}`}
              onClick={() => void update(api.removeShare(doc.id, user.id))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>

      <div className="dialog-actions spread">
        <button className="button" onClick={() => void copyLink()}>
          <Link2 size={16} /> {copied ? "Link copied" : "Copy link"}
        </button>
        <button className="button" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="muted small">The link only opens for people listed here.</p>
    </Dialog>
  );
}

function RoleSelect(props: {
  label: string;
  value: ShareRole;
  disabled?: boolean;
  onChange: (role: ShareRole) => void;
}) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.target.value as ShareRole)}
    >
      <option value="editor">Can edit</option>
      <option value="viewer">Can view</option>
    </select>
  );
}
