import { EditorialLoader } from "../components/chat/editorial-loader";

export default function Loading() {
  return (
    <main className="genie-shell grid min-h-svh place-items-center bg-[#FCFBF2] px-6">
      <EditorialLoader label="Loading page…" />
    </main>
  );
}
