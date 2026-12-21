"use client";

import React, { useEffect, useState } from "react";
import { collection, deleteDoc, doc, getDocs, setDoc } from "firebase/firestore";
import type { UserRole } from "@/types/auth";
import { getRoleLabel } from "@/lib/auth";
import { getFirebaseServices } from "@/lib/session/firebaseClient";
import { ASSIGNABLE_ROLES } from "@/lib/session/roles";

/** Owner-only list of studio_roles. Anyone not listed signs in as a learner. */
export function RoleAssignments() {
  const [rows, setRows] = useState<{ email: string; role: UserRole }[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("author");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const s = getFirebaseServices();
    if (!s) return;
    try {
      const snap = await getDocs(collection(s.db, "studio_roles"));
      setRows(snap.docs.map((d) => ({ email: d.id, role: d.data().role as UserRole })).sort((a, b) => a.email.localeCompare(b.email)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async (target: string, next: UserRole | null) => {
    const s = getFirebaseServices();
    const key = target.trim().toLowerCase();
    if (!s || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    try {
      if (next) await setDoc(doc(s.db, "studio_roles", key), { role: next });
      else await deleteDoc(doc(s.db, "studio_roles", key));
      setEmail("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <h3 className="text-sm font-bold text-ink">Studio roles</h3>
      <p className="mt-1 text-xs text-ink-muted">Accounts not listed here sign in as learners. Emails must be verified Google accounts.</p>
      <form
        className="mt-3 flex flex-wrap items-center gap-2 text-xs"
        onSubmit={(e) => {
          e.preventDefault();
          void save(email, role);
        }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          aria-label="Email"
          className="min-w-[16rem] rounded border border-edge bg-ground px-2 py-1.5 text-ink"
        />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="rounded border border-edge bg-ground px-2 py-1.5 text-ink">
          {ASSIGNABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {getRoleLabel(r).title}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded bg-accent px-3 py-1.5 font-medium text-accent-ink">
          Assign
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
      <ul className="mt-3 divide-y divide-line text-xs">
        {rows.map((r) => (
          <li key={r.email} className="flex items-center justify-between py-1.5">
            <span className="font-mono text-ink">{r.email}</span>
            <span className="flex items-center gap-3">
              <span className="text-ink-muted">{getRoleLabel(r.role).title}</span>
              <button type="button" onClick={() => void save(r.email, null)} className="text-ink-body hover:text-ink">
                Remove
              </button>
            </span>
          </li>
        ))}
        {rows.length === 0 && <li className="py-1.5 text-ink-muted">No roles assigned yet.</li>}
      </ul>
    </div>
  );
}
