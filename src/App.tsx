import { useCallback, useEffect, useReducer, useState } from "react";
import { track } from "./analytics";
import { PlayingCard } from "./components/PlayingCard";
import {
    availableActions,
    reduce,
    roundNet,
    type Action,
    type GameState,
    type Outcome,
} from "./game/engine";
import { formatHandValue, handValue } from "./game/hand";
import { DEFAULT_RULES as RULES } from "./game/rules";
import { loadState, saveState } from "./storage";

const CHIPS = [5, 25, 100, 500] as const;
const DEAL_STEP = 150; // ms between cards on the initial deal
const DEALER_STEP = 450; // ms between dealer draws
const FLIP_MS = 400;

const money = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const fmt = (n: number) => money.format(n);

const OUTCOME_LABEL: Record<Outcome, string> = {
    blackjack: "Blackjack!",
    win: "Win",
    push: "Push",
    lose: "Lose",
};

const reducer = (state: GameState, action: Action) =>
    reduce(state, action, RULES);

/** How long the dealer's reveal animation takes for a settled round. */
function revealDuration(state: GameState): number {
    const dealerDraws = Math.max(0, state.dealer.length - 2);
    const initialDeal = 4 * DEAL_STEP + FLIP_MS;
    return Math.max(initialDeal, FLIP_MS + dealerDraws * DEALER_STEP) + 150;
}

export default function App() {
    const [state, rawDispatch] = useReducer(reducer, undefined, loadState);
    const [revealedRound, setRevealedRound] = useState(state.round);
    const [showRules, setShowRules] = useState(false);

    useEffect(() => saveState(state), [state]);

    // Hold the results back until the dealer's cards have finished animating.
    const settled = state.phase === "settled";
    const revealed = settled && revealedRound === state.round;
    useEffect(() => {
        if (!settled || revealedRound === state.round) return;
        const timer = setTimeout(() => {
            setRevealedRound(state.round);
            track("round_end", {
                round: state.round,
                net: roundNet(state),
                outcomes: state.hands.map((h) => h.outcome),
                hands: state.hands.length,
            });
        }, revealDuration(state));
        return () => clearTimeout(timer);
    }, [settled, state, revealedRound]);

    const dispatch = useCallback(
        (action: Action) => {
            track("action", { ...action, round: state.round });
            rawDispatch(action);
        },
        [state.round],
    );

    const can = availableActions(state, RULES);
    const busy = settled && !revealed;
    const payouts = state.hands.reduce((sum, h) => sum + (h.payout ?? 0), 0);
    const shownBalance = busy ? state.balance - payouts : state.balance;
    const bettingOpen = state.phase === "betting" || revealed;
    const bankrupt =
        bettingOpen && state.bet === 0 && state.balance < RULES.minBet;
    const betOnTable = state.phase === "betting" ? state.bet : 0;

    // Keyboard shortcuts for desktop players.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.repeat || e.metaKey || e.ctrlKey) return;
            const key = e.key.toLowerCase();
            if (key === "h" && can.hit) dispatch({ type: "hit" });
            else if (key === "s" && can.stand) dispatch({ type: "stand" });
            else if (key === "d" && can.double) dispatch({ type: "double" });
            else if (key === "p" && can.split) dispatch({ type: "split" });
            else if (key === "enter" && bettingOpen) {
                dispatch(
                    state.phase === "betting" && state.bet > 0
                        ? { type: "deal" }
                        : { type: "rebet" },
                );
            } else return;
            e.preventDefault();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [can, bettingOpen, dispatch, state.phase, state.bet]);

    const holeHidden = state.phase === "player";
    const dealerDelay = (i: number) => {
        if (i < 2) return (i * 2 + 1) * DEAL_STEP;
        return FLIP_MS + (i - 2) * DEALER_STEP;
    };
    const dealerTotal = holeHidden
        ? state.dealer[0] && formatHandValue([state.dealer[0]])
        : state.dealer.length > 0 &&
          (revealed ? String(handValue(state.dealer).total) : null);

    return (
        <div className="app">
            <header className="topbar">
                <div className="stat">
                    <span className="stat-label">Balance</span>
                    <span className="stat-value" data-testid="balance">
                        {fmt(shownBalance)}
                    </span>
                </div>
                <div className="title">
                    <h1 className="logo">TEST</h1>
                    <button
                        className="info-btn"
                        aria-label="Table rules"
                        aria-expanded={showRules}
                        onClick={() => setShowRules((v) => !v)}
                    >
                        i
                    </button>
                </div>
                <div className="stat right">
                    <span className="stat-label">Bet</span>
                    <span className="stat-value">
                        {fmt(
                            betOnTable ||
                                state.hands.reduce((s, h) => s + h.bet, 0),
                        )}
                    </span>
                </div>
            </header>

            {showRules && (
                <div
                    className="rules-backdrop"
                    onClick={() => setShowRules(false)}
                >
                    <div
                        className="rules"
                        role="dialog"
                        aria-label="Table rules"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2>Table rules</h2>
                        <ul>
                            <li>Blackjack pays 3 to 2</li>
                            <li>Dealer stands on soft 17</li>
                            <li>
                                {RULES.decks} decks, reshuffled at the cut card
                            </li>
                            <li>
                                Double on any first two cards, also after a
                                split
                            </li>
                            <li>
                                Split up to {RULES.maxHands} hands; split aces
                                get one card each
                            </li>
                            <li>
                                Bets {fmt(RULES.minBet)}–{fmt(RULES.maxBet)}
                            </li>
                        </ul>
                        <button
                            className="btn primary"
                            onClick={() => setShowRules(false)}
                        >
                            Got it
                        </button>
                    </div>
                </div>
            )}

            <main className="table">
                <section className="dealer" aria-label="Dealer">
                    <div className="hand" key={`d-${state.round}`}>
                        {state.dealer.map((card, i) => (
                            <PlayingCard
                                key={card.id}
                                card={card}
                                faceDown={i === 1 && holeHidden}
                                delay={dealerDelay(i)}
                            />
                        ))}
                    </div>
                    {dealerTotal && (
                        <span className="total">{dealerTotal}</span>
                    )}
                </section>

                <div className="table-middle" aria-live="polite">
                    {state.reshuffled && state.phase !== "betting" && (
                        <span className="notice">Shoe reshuffled</span>
                    )}
                </div>

                <section className="player" aria-label="Your hands">
                    {state.phase === "betting" ? (
                        <div
                            className={`bet-spot ${state.bet > 0 ? "has-bet" : ""}`}
                        >
                            {state.bet > 0 ? fmt(state.bet) : "Place your bet"}
                        </div>
                    ) : (
                        <div className={`hands count-${state.hands.length}`}>
                            {state.hands.map((hand, h) => {
                                const active =
                                    state.phase === "player" &&
                                    h === state.active &&
                                    state.hands.length > 1;
                                return (
                                    <div
                                        className={`player-hand ${active ? "active" : ""}`}
                                        key={`${state.round}-${h}`}
                                    >
                                        <div className="hand">
                                            {hand.cards.map((card, i) => (
                                                <PlayingCard
                                                    key={card.id}
                                                    card={card}
                                                    delay={
                                                        h === 0 &&
                                                        i < 2 &&
                                                        !hand.fromSplit
                                                            ? i * 2 * DEAL_STEP
                                                            : 0
                                                    }
                                                />
                                            ))}
                                        </div>
                                        <div className="hand-info">
                                            <span className="total">
                                                {formatHandValue(hand.cards)}
                                            </span>
                                            <span className="chip-mini">
                                                {fmt(hand.bet)}
                                            </span>
                                        </div>
                                        {revealed && hand.outcome && (
                                            <div
                                                className={`outcome ${hand.outcome}`}
                                            >
                                                {OUTCOME_LABEL[hand.outcome]}
                                                {hand.outcome !== "push" && (
                                                    <small>
                                                        {hand.outcome === "lose"
                                                            ? `−${fmt(hand.bet)}`
                                                            : `+${fmt((hand.payout ?? 0) - hand.bet)}`}
                                                    </small>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            </main>

            <footer className="controls">
                {state.phase === "player" ? (
                    <div className="actions">
                        <button
                            className="btn"
                            disabled={!can.double}
                            onClick={() => dispatch({ type: "double" })}
                        >
                            Double
                        </button>
                        <button
                            className="btn"
                            disabled={!can.split}
                            onClick={() => dispatch({ type: "split" })}
                        >
                            Split
                        </button>
                        <button
                            className="btn primary"
                            onClick={() => dispatch({ type: "hit" })}
                        >
                            Hit
                        </button>
                        <button
                            className="btn primary"
                            onClick={() => dispatch({ type: "stand" })}
                        >
                            Stand
                        </button>
                    </div>
                ) : bankrupt ? (
                    <div className="actions single">
                        <button
                            className="btn primary"
                            onClick={() => dispatch({ type: "resetBankroll" })}
                        >
                            Out of chips — reset to {fmt(RULES.startingBalance)}
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="chips" role="group" aria-label="Chips">
                            {CHIPS.map((value) => {
                                const base =
                                    state.phase === "betting" ? state.bet : 0;
                                const disabled =
                                    busy ||
                                    base + value >
                                        Math.min(RULES.maxBet, state.balance);
                                return (
                                    <button
                                        key={value}
                                        className={`chip chip-${value}`}
                                        disabled={disabled}
                                        onClick={() =>
                                            dispatch({
                                                type: "addChip",
                                                amount: value,
                                            })
                                        }
                                        aria-label={`Add ${value}`}
                                    >
                                        {value}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="actions">
                            {state.phase === "betting" ? (
                                <>
                                    <button
                                        className="btn"
                                        disabled={state.bet === 0}
                                        onClick={() =>
                                            dispatch({ type: "clearBet" })
                                        }
                                    >
                                        Clear
                                    </button>
                                    <button
                                        className="btn primary wide"
                                        disabled={state.bet < RULES.minBet}
                                        onClick={() =>
                                            dispatch({ type: "deal" })
                                        }
                                    >
                                        Deal
                                    </button>
                                </>
                            ) : (
                                <button
                                    className="btn primary wide full"
                                    disabled={
                                        busy ||
                                        state.lastBet === 0 ||
                                        state.balance < RULES.minBet
                                    }
                                    onClick={() => dispatch({ type: "rebet" })}
                                >
                                    Rebet{" "}
                                    {fmt(
                                        Math.min(state.lastBet, state.balance),
                                    )}{" "}
                                    &amp; deal
                                </button>
                            )}
                        </div>
                    </>
                )}
            </footer>
        </div>
    );
}
