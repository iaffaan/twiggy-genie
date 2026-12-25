"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { cities, preferences, allergens, profileSchema, type Profile } from "@twiggy/shared";
import { AccountError, call, profile, feedback } from "../../../lib/account";

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<Profile>();
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    profile().then(
      (value) => {
        if (current) setUser(value);
      },
      (error) => {
        if (!current) return;
        if (error instanceof AccountError && error.status === 401) router.replace("/login");
        else setNotice(feedback(error));
      },
    );
    return () => {
      current = false;
    };
  }, [router]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const update = profileSchema.safeParse({
      displayName: f.get("displayName"),
      diet: f.get("diet"),
      city: f.get("city"),
      allergens: f.getAll("allergens"),
      budget: Number(f.get("budget")),
      address: {
        label: f.get("label"),
        text: f.get("address"),
        lat: Number(f.get("lat")),
        lng: Number(f.get("lng")),
      },
    });
    setSaved(false);
    if (!update.success) return setNotice("Check your name, preferences, address and coordinates.");
    setBusy(true);
    setNotice("");
    try {
      setUser(await profile(update.data));
      setSaved(true);
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) router.replace("/login");
      else setNotice(feedback(error));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setSaved(false);
    try {
      await call("auth/logout");
      window.location.replace("/login");
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) window.location.replace("/login");
      else setNotice("Sign out could not be confirmed. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  if (!user)
    return (
      <section className="panel text-center" role="status">
        {notice || "Checking your session…"}
        {notice && (
          <button className="primary mt-4" onClick={() => window.location.reload()}>
            Retry
          </button>
        )}
      </section>
    );
  return (
    <section className="panel">
      <div className="flex items-center justify-between gap-4">
        <h1>Your profile</h1>
        <div className="flex items-center gap-4">
          <Link className="text-sm font-bold text-orange-800 no-underline" href="/approve">
            Approvals
          </Link>
          <button disabled={busy} className="font-bold text-orange-800" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
      <p>
        {user.complete
          ? "Update your preferences and delivery details."
          : "Complete your profile to save your preferences."}
      </p>
      <form onSubmit={save} className="grid gap-5 sm:grid-cols-2">
        <label>
          Display name
          <input
            required
            name="displayName"
            maxLength={80}
            autoComplete="nickname"
            defaultValue={user.displayName ?? ""}
          />
        </label>
        <label>
          City
          <select name="city" required defaultValue={user.city ?? ""}>
            <option value="">Choose city</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Diet
          <select name="diet" required defaultValue={user.diet ?? ""}>
            <option value="">Choose diet</option>
            {preferences.map((d) => (
              <option key={d} value={d}>
                {
                  {
                    veg: "Vegetarian",
                    jain: "Jain",
                    eggetarian: "Eggetarian",
                    nonveg: "Non-vegetarian",
                  }[d]
                }
              </option>
            ))}
          </select>
        </label>
        <label>
          Default budget (₹)
          <input
            name="budget"
            type="number"
            required
            min="1"
            max="1000000"
            defaultValue={user.budget ?? 500}
          />
        </label>
        <fieldset className="sm:col-span-2">
          <legend>Allergens to avoid</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {allergens.map((a) => (
              <label
                className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 capitalize"
                key={a}
              >
                <input
                  type="checkbox"
                  name="allergens"
                  value={a}
                  defaultChecked={user.allergens.includes(a)}
                />
                {a.replace("_", " ")}
              </label>
            ))}
          </div>
          <small>
            Only the listed allergens are supported. An unlisted allergy cannot be checked.
          </small>
        </fieldset>
        <label>
          Address label
          <input
            required
            name="label"
            maxLength={40}
            defaultValue={user.address?.label ?? "Home"}
          />
        </label>
        <label>
          Delivery address
          <input
            required
            name="address"
            maxLength={300}
            autoComplete="street-address"
            defaultValue={user.address?.text ?? ""}
          />
        </label>
        <small className="sm:col-span-2">
          Drop a pin in your preferred map app. Copy its decimal latitude first, then longitude.
        </small>
        <label>
          Latitude
          <input
            required
            type="number"
            step="any"
            min="-90"
            max="90"
            name="lat"
            defaultValue={user.address?.lat}
          />
        </label>
        <label>
          Longitude
          <input
            required
            type="number"
            step="any"
            min="-180"
            max="180"
            name="lng"
            defaultValue={user.address?.lng}
          />
        </label>
        {notice && (
          <span role="alert" className="sm:col-span-2">
            {notice}
          </span>
        )}
        {saved && (
          <span className="sm:col-span-2 text-green-800" role="status">
            Profile saved.
          </span>
        )}
        <button disabled={busy} className="primary sm:col-span-2">
          {busy ? "Working…" : "Save profile"}
        </button>
      </form>
    </section>
  );
}
