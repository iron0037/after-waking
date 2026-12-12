/**
 * The game's own dialogs, in place of the browser's (AW-322, AW-323): a confirm for choices that can't be taken back,
 * and the story card that comes up when a story path moves on.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { answerCovenant, covenantInvitation } from "../sim";
import { useSession, type GameSession, type StoryCard } from "./session";
import "./dialogs.css";

/** A pending yes/no question, raised with `session.confirm(...)`; with `input`, it asks for a line of text too (AW-340). */
export function ConfirmDialog({ session }: { session: GameSession }) {
  useSession(session);
  const ask = session.pendingConfirm;
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setText(ask?.input?.initial ?? "");
    // Straight into the field, its text selected, ready to type over.
    setTimeout(() => {
      field.current?.focus();
      field.current?.select();
    }, 0);
  }, [ask]);
  const problem = ask?.input?.validate?.(text) ?? null;
  const submit = () => {
    if (!problem) session.resolveConfirm(true, text);
  };
  useEffect(() => {
    if (!ask) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        session.resolveConfirm(false);
      } else if (ev.key === "Enter") {
        ev.stopPropagation();
        ev.preventDefault();
        submit();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ask, text, problem]);
  if (!ask) return null;
  return (
    <div class="overlay dialog-overlay" onClick={() => session.resolveConfirm(false)}>
      <div class={`dialog ${ask.tone === "danger" ? "dialog-danger" : ""}`} role="alertdialog" aria-label={ask.title} onClick={(e) => e.stopPropagation()}>
        <h3 class="dialog-title">{ask.title}</h3>
        <p class="dialog-text">{ask.text}</p>
        {ask.input && (
          <>
            <input
              ref={field}
              class="dialog-input"
              value={text}
              maxLength={ask.input.maxLength}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
              aria-invalid={problem !== null}
            />
            {problem && <div class="dialog-problem small">{problem}</div>}
          </>
        )}
        <div class="dialog-buttons">
          <button class="btn" onClick={() => session.resolveConfirm(false)}>
            {ask.cancelLabel ?? "Cancel"}
          </button>
          <button class={`btn ${ask.tone === "danger" ? "danger" : "primary"}`} autoFocus={!ask.input} disabled={problem !== null} onClick={submit}>
            {ask.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A story path moved on (AW-322): what was learned, and where it points now. */
/** "Open the journal" gets the card itself: closing the card first cleared it before the app could read its path (AW-356). */
export function StoryCardPopup({ session, onJournal }: { session: GameSession; onJournal: (card: StoryCard) => void }) {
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
              onJournal(card);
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

/**
 * The Covenant's invitation (AW-337): the first time they have an errand for you, a listener asks you to take up
 * their dossier. Saying no is for good. A Covenant captain isn't asked; the elders hand it over.
 */
export function CovenantInvite({ session }: { session: GameSession }) {
  useSession(session);
  const invite = covenantInvitation(session.state, session.world);
  if (!invite || session.busy || session.storyCard || session.pendingConfirm) return null;
  const answer = (join: boolean) => session.act((s, w) => answerCovenant(s, w, join), { timelapse: false });
  return (
    <div class="overlay dialog-overlay">
      <div class="dialog story-card story-covenant covenant-invite" role="dialog" aria-label={invite.title}>
        <div class="story-kicker">The Covenant</div>
        <h3 class="dialog-title">{invite.title}</h3>
        {invite.paragraphs.map((p, i) => (
          <p key={i} class="dialog-text">
            {p}
          </p>
        ))}
        {invite.insider ? (
          <div class="dialog-buttons">
            <button class="btn primary" autoFocus onClick={() => answer(true)}>
              Take the dossier
            </button>
          </div>
        ) : (
          <>
            <div class="story-next small">
              <span class="story-next-label">Your answer stands</span>
              <p>Yes earns the Covenant's trust and errands, and opens their trail; the Lyceum and Helm will think less of you. No closes the trail for good: they won't ask again.</p>
            </div>
            <div class="dialog-buttons">
              <button class="btn" onClick={() => answer(false)}>
                Turn her down
              </button>
              <button class="btn primary" autoFocus onClick={() => answer(true)}>
                Take up the dossier
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
