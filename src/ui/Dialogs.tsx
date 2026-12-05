/**
 * The game's own dialogs, in place of the browser's (AW-322, AW-323): a confirm for choices that can't be taken back,
 * and the story card that comes up when a story path moves on.
 */
import { useEffect } from "preact/hooks";
import { useSession, type GameSession } from "./session";
import "./dialogs.css";

/** A pending yes/no question, raised with `session.confirm(...)`. */
export function ConfirmDialog({ session }: { session: GameSession }) {
  useSession(session);
  const ask = session.pendingConfirm;
  useEffect(() => {
    if (!ask) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        session.resolveConfirm(false);
      } else if (ev.key === "Enter") {
        ev.stopPropagation();
        session.resolveConfirm(true);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ask]);
  if (!ask) return null;
  return (
    <div class="overlay dialog-overlay" onClick={() => session.resolveConfirm(false)}>
      <div class={`dialog ${ask.tone === "danger" ? "dialog-danger" : ""}`} role="alertdialog" aria-label={ask.title} onClick={(e) => e.stopPropagation()}>
        <h3 class="dialog-title">{ask.title}</h3>
        <p class="dialog-text">{ask.text}</p>
        <div class="dialog-buttons">
          <button class="btn" onClick={() => session.resolveConfirm(false)}>
            {ask.cancelLabel ?? "Cancel"}
          </button>
          <button class={`btn ${ask.tone === "danger" ? "danger" : "primary"}`} autoFocus onClick={() => session.resolveConfirm(true)}>
            {ask.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A story path moved on (AW-322): what was learned, and where it points now. */
export function StoryCardPopup({ session, onJournal }: { session: GameSession; onJournal: () => void }) {
  useSession(session);
  const card = session.storyCard;
  if (!card || session.busy) return null;
  return (
    <div class="overlay dialog-overlay">
      <div class={`dialog story-card story-${card.path}`} role="dialog" aria-label={card.title}>
        <div class="story-kicker">{card.kicker}</div>
        <h3 class="dialog-title">{card.title}</h3>
        <p class="dialog-text">{card.text}</p>
        {card.next && (
          <div class="story-next">
            <span class="story-next-label">Next</span>
            <p>{card.next}</p>
          </div>
        )}
        <div class="dialog-buttons">
          <button
            class="btn"
            onClick={() => {
              session.closeStoryCard();
              onJournal();
            }}
          >
            Open the journal
          </button>
          <button class="btn primary" autoFocus onClick={() => session.closeStoryCard()}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
