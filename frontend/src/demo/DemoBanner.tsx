import { resetDemo } from "./server";

export default function DemoBanner() {
  return (
    <aside className="demo-banner" aria-label="About this demo">
      <span>
        <strong>Demo.</strong> Sample data, and the blockchain is simulated in your browser. Try it: sign in as Admin, open
        PCM-2026-014, then Mixing. Change the net weight, save, and press Verify Integrity.
      </span>
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          resetDemo();
          window.location.assign(import.meta.env.BASE_URL);
        }}
      >
        Start over
      </button>
    </aside>
  );
}
