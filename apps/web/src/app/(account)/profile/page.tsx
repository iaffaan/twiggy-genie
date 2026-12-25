"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { preferences, allergens, profileSchema, type GeoPoint, type Profile } from "@twiggy/shared";
import { AccountError, call, profile, feedback } from "../../../lib/account";
import {
  geolocationErrorMessage,
  getCityCenterPoint,
  selectCityLocation,
  SUPPORTED_CITIES,
  type CoordinateSource,
} from "../../../lib/location-picker";
import { PreferenceMemorySection } from "../../../components/profile/preference-memory-section";

const DIET_LABELS: Record<(typeof preferences)[number], string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

export default function ProfilePage() {
  const router = useRouter();
  const handleUnauthorized = useCallback(() => router.replace("/login"), [router]);
  const [user, setUser] = useState<Profile>();
  const [editing, setEditing] = useState(false);
  const [selectedCity, setSelectedCity] = useState("");
  const [coords, setCoords] = useState<GeoPoint | null>(null);
  const [coordSource, setCoordSource] = useState<CoordinateSource>("city_default");
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const hydrateLocation = useCallback((value: Profile) => {
    const city = value.city ?? "";
    setSelectedCity(city);
    setLocationNotice("");
    if (value.address) {
      setCoords({ lat: value.address.lat, lng: value.address.lng });
      setCoordSource(value.address.simulated ? "city_default" : "saved");
    } else {
      setCoords(getCityCenterPoint(city));
      setCoordSource("city_default");
    }
  }, []);

  useEffect(() => {
    let current = true;
    profile().then(
      (value) => {
        if (current) {
          setUser(value);
          hydrateLocation(value);
          // Only open edit mode automatically if profile has never been completed.
          setEditing(!value.complete);
        }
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
  }, [hydrateLocation, router]);

  function handleCityChange(nextCity: string) {
    const next = selectCityLocation(nextCity);
    setSelectedCity(next.city);
    setCoords(next.point);
    setCoordSource(next.source);
    setLocationNotice("");
  }

  function useCurrentLocation() {
    setLocationNotice("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice(geolocationErrorMessage());
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setCoordSource("gps");
        setLocationNotice("");
        setLocating(false);
      },
      (err) => {
        setLocationNotice(geolocationErrorMessage(err.code));
        if (!coords) {
          setCoords(getCityCenterPoint(selectedCity));
          setCoordSource("city_default");
        }
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  }

  function resetToCityCenter() {
    setCoords(getCityCenterPoint(selectedCity));
    setCoordSource("city_default");
    setLocationNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const resolvedCity = String(f.get("city") ?? selectedCity);
    const resolvedCoords = coords ?? getCityCenterPoint(resolvedCity);
    if (!resolvedCoords) {
      return setNotice("Choose a supported city so we can set your delivery area.");
    }
    const update = profileSchema.safeParse({
      displayName: f.get("displayName"),
      diet: f.get("diet"),
      city: resolvedCity,
      allergens: f.getAll("allergens"),
      budget: Number(f.get("budget")),
      address: {
        label: f.get("label"),
        text: f.get("address"),
        lat: resolvedCoords.lat,
        lng: resolvedCoords.lng,
      },
    });
    setSaved(false);
    if (!update.success) {
      return setNotice("Check your name, preferences, city and delivery address.");
    }
    setBusy(true);
    setNotice("");
    try {
      const updated = await profile(update.data);
      setUser(updated);
      hydrateLocation(updated);
      setSaved(true);
      setEditing(false);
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

  if (!user) {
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
  }

  return (
    <section className="panel genie-shell border-[1.5px] border-[#141414] shadow-[3px_3px_0_#141414]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E4DA] pb-5">
        <div>
          <h1 className="genie-serif text-4xl font-normal tracking-tight text-[#141414]">
            Your profile
          </h1>
          <p className="mt-1 mb-0 text-sm text-[#525148]">
            {editing
              ? "Update your dietary preferences, budget, and delivery address."
              : user.complete
                ? "Your saved ordering preferences and delivery address."
                : "Complete your profile to save your preferences."}
          </p>
        </div>

        <nav aria-label="Profile navigation" className="flex flex-wrap items-center gap-3">
          <Link
            href="/chat"
            className="rounded-lg border border-[#E5E4DA] bg-[#FCFBF2] px-3 py-1.5 text-xs font-bold text-[#141414] no-underline hover:border-[#141414]"
          >
            Chat
          </Link>
          <Link
            href="/approve"
            className="rounded-lg border border-[#E5E4DA] bg-[#FCFBF2] px-3 py-1.5 text-xs font-bold text-[#141414] no-underline hover:border-[#141414]"
          >
            Approvals
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={logout}
            className="cursor-pointer rounded-lg border border-[#141414] bg-white px-3 py-1.5 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2]"
          >
            Sign out
          </button>
        </nav>
      </div>

      {saved && !editing && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-[#141414] bg-[#EED8FF] px-4 py-2.5 text-sm font-semibold text-[#141414]"
        >
          Profile saved.
        </div>
      )}

      {notice && !editing && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm font-medium text-[#991B1B]"
        >
          {notice}
        </div>
      )}

      {!editing ? (
        <div className="mt-6 space-y-5">
          <dl className="grid gap-3.5 sm:grid-cols-2">
            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">Display name</dt>
              <dd className="mt-1.5 text-base font-bold text-[#141414]">
                {user.displayName || "Not set"}
              </dd>
            </div>

            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">City</dt>
              <dd className="mt-1.5 text-base font-bold text-[#141414]">
                {user.city || "Not set"}
              </dd>
            </div>

            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">Diet</dt>
              <dd className="mt-2">
                {user.diet ? (
                  <span className="genie-micro inline-flex rounded-full bg-[#F9A83B] px-3 py-1 text-[#141414]">
                    {DIET_LABELS[user.diet]}
                  </span>
                ) : (
                  <span className="text-sm text-[#525148]">Not set</span>
                )}
              </dd>
            </div>

            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">Default budget</dt>
              <dd className="mt-1.5 text-base font-bold text-[#141414]">
                {user.budget !== null ? `₹${user.budget}` : "Not set"}
              </dd>
            </div>

            <div className="genie-card p-4 sm:col-span-2">
              <dt className="genie-micro text-[#525148]">Allergens to avoid</dt>
              <dd className="mt-2 flex flex-wrap gap-2">
                {user.allergens.length > 0 ? (
                  user.allergens.map((a) => (
                    <span
                      key={a}
                      className="genie-micro rounded-full bg-[#EED8FF] px-3 py-1 text-[#141414]"
                    >
                      {a.replace("_", " ")}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-[#525148]">None selected</span>
                )}
              </dd>
            </div>

            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">Address label</dt>
              <dd className="mt-1.5 text-base font-bold text-[#141414]">
                {user.address?.label || "Not set"}
              </dd>
            </div>

            <div className="genie-card p-4">
              <dt className="genie-micro text-[#525148]">Coordinates</dt>
              <dd className="mt-1.5 font-mono text-sm text-[#141414]">
                {user.address ? `${user.address.lat}, ${user.address.lng}` : "Not set"}
              </dd>
            </div>

            <div className="genie-card p-4 sm:col-span-2">
              <dt className="genie-micro text-[#525148]">Delivery address</dt>
              <dd className="mt-1.5 text-sm font-medium text-[#141414]">
                {user.address?.text || "Not set"}
              </dd>
            </div>
          </dl>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => {
                setSaved(false);
                setNotice("");
                hydrateLocation(user);
                setEditing(true);
              }}
              className="genie-cta cursor-pointer px-5 py-2.5 text-sm font-bold"
            >
              Edit profile
            </button>
          </div>

          <PreferenceMemorySection onUnauthorized={handleUnauthorized} />
        </div>
      ) : (
        <form onSubmit={save} className="mt-6 grid gap-5 sm:grid-cols-2">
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
            Diet
            <select name="diet" required defaultValue={user.diet ?? ""}>
              <option value="">Choose diet</option>
              {preferences.map((d) => (
                <option key={d} value={d}>
                  {DIET_LABELS[d]}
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
          <label>
            Address label
            <input
              required
              name="label"
              maxLength={40}
              defaultValue={user.address?.label ?? "Home"}
            />
          </label>
          <div className="genie-card space-y-3 p-4 sm:col-span-2">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-48 flex-1">
                City
                <select
                  name="city"
                  required
                  value={selectedCity}
                  onChange={(e) => handleCityChange(e.target.value)}
                >
                  <option value="">Choose city</option>
                  {SUPPORTED_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={locating || busy}
                onClick={useCurrentLocation}
                className="mb-0.5 cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-3 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2] disabled:opacity-50"
              >
                {locating ? "Locating…" : "Use my current location"}
              </button>
              {coordSource === "gps" && selectedCity && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={resetToCityCenter}
                  className="mb-0.5 cursor-pointer rounded-xl border border-[#E5E4DA] bg-[#FCFBF2] px-3 py-3 text-xs font-semibold text-[#525148] hover:border-[#141414] hover:text-[#141414]"
                >
                  Use city center
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="m-0 text-xs text-[#525148]">
                Coordinates auto-populate from your selected city—no manual latitude/longitude
                needed.
              </p>
              {coordSource === "gps" && (
                <span
                  role="status"
                  className="genie-micro rounded-full bg-[#EED8FF] px-3 py-1 text-[#141414]"
                >
                  Using exact location
                </span>
              )}
            </div>
            {locationNotice && (
              <p role="status" className="m-0 text-xs font-medium text-[#991B1B]">
                {locationNotice}
              </p>
            )}
            <input type="hidden" name="lat" value={coords?.lat ?? ""} />
            <input type="hidden" name="lng" value={coords?.lng ?? ""} />
          </div>
          <label className="sm:col-span-2">
            Delivery address
            <input
              required
              name="address"
              maxLength={300}
              autoComplete="street-address"
              defaultValue={user.address?.text ?? ""}
            />
          </label>
          <fieldset className="sm:col-span-2">
            <legend>Allergens to avoid</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {allergens.map((a) => (
                <label
                  className="flex items-center gap-2 rounded-xl border border-[#E5E4DA] bg-[#FCFBF2] px-3 py-2 capitalize"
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
          {notice && (
            <span role="alert" className="sm:col-span-2">
              {notice}
            </span>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 sm:col-span-2">
            {user.complete && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setNotice("");
                  hydrateLocation(user);
                  setEditing(false);
                }}
                className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-5 py-2.5 text-sm font-bold text-[#141414] hover:bg-[#FCFBF2]"
              >
                Cancel
              </button>
            )}
            <button
              disabled={busy}
              className="genie-cta cursor-pointer px-6 py-2.5 text-sm font-bold"
            >
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
